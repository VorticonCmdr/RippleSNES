// NEC µPD96050. Keep instruction and data ROM outside mutable CPU state.
#include "upd96050.h"

void upd_unpack(UpdRom *rom, const uint8_t *program, const uint8_t *data) {
    for (unsigned i = 0; i < UPD_PROGRAM; i++, program += 3)
        rom->program[i] = program[0] | program[1] << 8 | program[2] << 16;
    for (unsigned i = 0; i < UPD_DATA; i++, data += 2)
        rom->data[i] = data[0] | data[1] << 8;
}

// Instruction semantics adapted from the ares µPD96050 processor.
// Copyright (c) 2004-2025 ares team, Near et al. See ares.license.txt.
enum { OV0=1, OV1=2, ZERO=4, CARRY=8, SIGN=16, SIGN1=32 };
enum { BYTE_MODE=0x400, HALF=0x1000, REQUEST=0x8000 };

static uint16_t word(const uint8_t *ram, unsigned dp) {
    return ram[2*dp] | ram[2*dp+1] << 8;
}

static uint16_t status(const UpdCpu *u) {
    return u->sr & BYTE_MODE ? u->sr & ~HALF : u->sr;
}

static void store(UpdCpu *u, const UpdRom *rom, uint8_t *ram, unsigned dst, uint16_t v) {
    switch (dst) {
    case 1: case 2: u->acc[dst-1] = v; break;
    case 3: u->tr = v; break;
    case 4: u->dp = v & 2047; break;
    case 5: u->rp = v & 2047; break;
    case 6: u->dr = v; u->sr |= REQUEST; break;
    case 7: u->sr = (status(u) & 0x907c) | (v & ~0x907c); break;
    case 8: case 9: u->so = v; break;
    case 10: u->k = v; break;
    case 11: u->k = v; u->l = rom->data[u->rp]; break;
    case 12: u->l = v; u->k = word(ram, u->dp | 0x40); break;
    case 13: u->l = v; break;
    case 14: u->trb = v; break;
    case 15: ram[2*u->dp] = v; ram[2*u->dp+1] = v >> 8; break;
    }
}

static void branch(UpdCpu *u, unsigned op) {
    unsigned code = (op >> 13) & 511;
    unsigned target = ((op & 3) << 11) | ((op >> 2) & 2047);
    if (!code) {
        u->pc = u->so & 0x3fff;
        return;
    }
    if ((code & ~0x41u) == 0x100) {
        if (code & 64) {
            u->stack[u->sp] = u->pc;
            u->sp = (u->sp + 1) & 15;
        }
        u->pc = target | ((code & 1) << 13);
        return;
    }
    unsigned take = 0;
    if (code >= 0x80 && code < 0xb0 && !(code & 1)) {
        static const uint8_t bits[] = {CARRY, ZERO, OV0, OV1, SIGN, SIGN1};
        take = !!(u->flags[(code >> 2) & 1] & bits[(code - 0x80) >> 3]) == ((code >> 1) & 1);
    } else if (code >= 0xb0 && code <= 0xb3) {
        take = ((u->dp & 15) == ((code & 2) ? 15 : 0)) ^ (code & 1);
    } else if (code == 0xb4 || code == 0xb8) {
        take = 1; // No serial input or output acknowledge on this board.
    } else if (code == 0xbc || code == 0xbe) {
        take = !!(u->sr & REQUEST) == ((code >> 1) & 1);
    }
    if (take) u->pc = (u->pc & 0x2000) | target;
}

static uint16_t source(UpdCpu *u, const UpdRom *rom, const uint8_t *ram, unsigned src) {
    switch (src) {
    case 0: return u->trb;
    case 1: case 2: return u->acc[src-1];
    case 3: return u->tr;
    case 4: return u->dp;
    case 5: return u->rp;
    case 6: return rom->data[u->rp];
    case 7: return u->flags[0] & SIGN1 ? 0x7fff : 0x8000;
    case 8: u->sr |= REQUEST; return u->dr;
    case 9: return u->dr;
    case 10: return status(u);
    case 11: case 12: return u->si;
    case 13: return u->k;
    case 14: return u->l;
    default: return word(ram, u->dp);
    }
}

static void arithmetic(UpdCpu *u, unsigned index, unsigned alu, uint16_t p) {
    uint16_t q = u->acc[index], r;
    unsigned carry = !!(u->flags[index ^ 1] & CARRY);
    switch (alu) {
    case 1: r = q | p; break;
    case 2: r = q & p; break;
    case 3: r = q ^ p; break;
    case 4: r = q - p; break;
    case 5: r = q + p; break;
    case 6: r = q - p - carry; break;
    case 7: r = q + p + carry; break;
    case 8: p = 1; r = q - 1; break;
    case 9: p = 1; r = q + 1; break;
    case 10: r = ~q; break;
    case 11: r = (q >> 1) | (q & 0x8000); break;
    case 12: r = (q << 1) | carry; break;
    case 13: r = (q << 2) | 3; break;
    case 14: r = (q << 4) | 15; break;
    default: r = (q << 8) | (q >> 8); break;
    }
    unsigned old = u->flags[index];
    unsigned sign = r >> 15;
    unsigned held = old & OV1 ? !!(old & SIGN1) : sign;
    unsigned flags = (r ? 0 : ZERO) | sign * SIGN | held * SIGN1;
    if (alu >= 4 && alu <= 9) {
        unsigned overflow = ((q ^ r) & (p ^ (alu & 1 ? r : q))) >> 15;
        if (overflow) flags |= OV0;
        if (overflow && (old & OV1)) {
            if (sign == held) flags |= OV1;
        } else if (overflow || (old & OV1)) flags |= OV1;
        if (((q ^ p ^ r) >> 15) ^ overflow) flags |= CARRY;
    } else if ((alu == 11 && (q & 1)) || (alu == 12 && (q >> 15))) flags |= CARRY;
    u->acc[index] = r;
    u->flags[index] = flags;
}

// Latch the move source before arithmetic. Destination writes take priority
// over simultaneous accumulator and address updates.
static void parallel(UpdCpu *u, const UpdRom *rom, uint8_t *ram, unsigned op) {
    uint16_t bus = source(u, rom, ram, (op >> 4) & 15);
    unsigned alu = (op >> 16) & 15, dst = op & 15;
    if (alu) {
        uint16_t p;
        switch ((op >> 20) & 3) {
        case 0: p = word(ram, u->dp); break;
        case 1: p = bus; break;
        case 2: p = u->m; break;
        default: p = u->n; break;
        }
        arithmetic(u, (op >> 15) & 1, alu, p);
    }
    store(u, rom, ram, dst, bus);
    if (dst != 4) {
        // The pinned implementation clears DP bits 8..10 on low modification.
        switch ((op >> 13) & 3) {
        case 1: u->dp = (u->dp & 0xf0) | ((u->dp + 1) & 15); break;
        case 2: u->dp = (u->dp & 0xf0) | ((u->dp - 1) & 15); break;
        case 3: u->dp &= 0xf0; break;
        }
        u->dp ^= (op >> 5) & 0xf0;
    }
    if (dst != 5 && (op & 256)) u->rp = (u->rp - 1) & 2047;
}

void upd_step(UpdCpu *u, const UpdRom *rom, uint8_t *ram) {
    unsigned op = rom->program[u->pc];
    u->pc = (u->pc + 1) & 0x3fff;
    switch (op >> 22) {
    case 0: parallel(u, rom, ram, op); break;
    case 1:
        parallel(u, rom, ram, op);
        u->sp = (u->sp - 1) & 15;
        u->pc = u->stack[u->sp];
        break;
    case 2: branch(u, op); break;
    case 3: store(u, rom, ram, op & 15, op >> 6); break;
    }
    uint32_t product = (int32_t)(int16_t)u->k * (int16_t)u->l;
    u->m = product >> 15;
    u->n = product << 1;
}

// Both transfer directions share the same half-word latch. In byte mode
// the status output masks it and the high data byte is preserved.
uint8_t upd_port(UpdCpu *u, unsigned address, int write, uint8_t value) {
    if (address & 1) return status(u) >> 8;
    unsigned high = (u->sr & (BYTE_MODE | HALF)) == HALF;
    unsigned shift = high ? 8 : 0;
    uint8_t result = u->dr >> shift;
    if (write) u->dr = (u->dr & ~(255 << shift)) | (value << shift);
    if (!(u->sr & BYTE_MODE)) u->sr ^= HALF;
    if (high || (u->sr & BYTE_MODE)) u->sr &= ~REQUEST;
    return result;
}
