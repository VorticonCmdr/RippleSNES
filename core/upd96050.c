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

void upd_step(UpdCpu *u, const UpdRom *rom, uint8_t *ram) {
    unsigned op = rom->program[u->pc];
    u->pc = (u->pc + 1) & 0x3fff;
    switch (op >> 22) {
    case 0: break;
    case 1:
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
