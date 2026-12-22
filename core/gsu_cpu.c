// Functional Super FX execution. One prefetched opcode and a visible R15.
// G29 provides fetched bytes and can defer RAM instructions until data is ready.
// Instruction reference: ares GSU (see ares.license.txt and docs/g28.md).
#include "gsu.h"

enum {
    Z = 2, CY = 4, S = 8, OV = 16,
    ALT1 = 0x100, ALT2 = 0x200, B = 0x1000,
    NO_WRITE = 16,
};

static void flag(Gsu *g, unsigned mask, bool value) {
    g->sfr = value ? g->sfr | mask : g->sfr & ~mask;
}

static void sign_zero(Gsu *g, uint16_t x, unsigned sign) {
    flag(g, S, x & sign);
    flag(g, Z, x == 0);
}

static bool branch(unsigned op, unsigned flags) {
    bool test;
    switch (op >> 1) {
        case 2: return true;
        case 3: test = !!(flags & S) != !!(flags & OV); break;
        case 4: test = flags & Z; break;
        case 5: test = flags & S; break;
        case 6: test = flags & CY; break;
        default: test = flags & OV; break;
    }
    return test == (op & 1);
}

static void color(Gsu *g, uint8_t x) {
    if (g->por & 4) x >>= 4;
    if (g->por & 12) x = (g->colr & 0xf0) | (x & 15);
    g->colr = x;
}

#ifndef GSU_TIMING
static bool fetch(Cart *c, Gsu *g, uint16_t pc, uint8_t *byte) {
    unsigned bank = (unsigned)g->pbr << 16;
    uint16_t offset = pc - g->cbr;
    if (offset >= 512) return gsu_read(c, bank | pc, byte);
    uint32_t line = UINT32_C(1) << (offset >> 4);
    if (!(g->valid & line)) {
        unsigned base = offset & ~15u;
        for (unsigned i = base; i < base + 16; ++i)
            if (!gsu_read(c, bank | (uint16_t)(g->cbr + i), &g->cache[i])) return false;
        g->valid |= line;
    }
    *byte = g->cache[offset];
    return true;
}

// All three forms of word access use the opposite byte of the same
// aligned pair, even when the low byte lives at an odd address.
static bool gsu_transfer(Cart *c, uint16_t address, bool store, bool byte, uint16_t *value) {
    Gsu *g = c->deviceState;
    g->ramaddr = address;
    unsigned a = 0x700000 | ((unsigned)g->rambr << 16) | address;
    if (store) {
        gsu_write(c, a, *value);
        if (!byte) gsu_write(c, a ^ 1, *value >> 8);
        return true;
    }
    uint8_t lo = 0, hi = 0;
    gsu_read(c, a, &lo);
    if (!byte) gsu_read(c, a ^ 1, &hi);
    *value = lo | (hi << 8);
    return true;
}
#endif

bool gsu_step(Cart *c) {
    Gsu *g = c->deviceState;
    unsigned op = g->pipeline, group = op >> 4, n = op & 15;
    unsigned flags = g->sfr;
    bool a1 = flags & ALT1, a2 = flags & ALT2, carry = flags & CY;
    if (!(flags & GSU_GO)) return false;
#ifndef GSU_PIXELS
    if (op == 0x4c) return false;
#endif

    bool relative = op >= 5 && op < 16;
    unsigned count = gsu_operands(op);
#ifdef GSU_TIMING
    const uint8_t *bytes = g->timing.bytes;
#else
    bool ram = ((group == 3 || group == 4) && n < 12) || op == 0x90 ||
               ((group == 10 || group == 15) && (a1 || a2));
    if (ram && !(g->scmr & GSU_RAN)) return false;
    if ((flags & GSU_R) && (op == 0xef || (op == 0xdf && (!a2 || a1)))) return false;
    uint8_t bytes[3] = {0};
    for (unsigned i = 0; i <= count; ++i)
        if (!fetch(c, g, g->r[15] + i, &bytes[i])) return false;
#endif
    // Keep architectural PC and pipeline unchanged until the instruction
    // can retire. A store of R15 sees the PC after its operands.
    uint16_t pc = g->r[15] + count;
    uint16_t x = (g->src & 15) == 15 ? pc : g->r[g->src & 15];
    uint16_t y = n == 15 ? pc : g->r[n];
    unsigned dest = g->dst & 15;
    uint16_t value = 0;
    bool setSZ = false, keep = false;
    unsigned sign = 0x8000;

    if (relative) {
        keep = true;
        dest = branch(op, flags) ? 15 : NO_WRITE;
        value = pc + (int8_t)bytes[0];
    } else if (group == 1 || group == 11) { // TO/FROM, MOVE/MOVES
        if (!(flags & B)) {
            if (group == 1) g->dst = n;
            else g->src = n;
            dest = NO_WRITE;
            keep = true;
        } else if (group == 1) {
            dest = n;
            value = x;
        } else {
            value = y;
            flag(g, OV, y & 0x80);
            setSZ = true;
        }
    } else if (group == 2) { // WITH
        g->src = g->dst = n;
        g->sfr |= B;
        keep = true;
        dest = NO_WRITE;
    } else if ((group == 3 || group == 4) && n < 12) {
        value = x;
        if (!gsu_transfer(c, y, group == 3, a1, &value)) return false;
        if (group == 3) dest = NO_WRITE;
    } else if (group == 5 || group == 6) {
        bool sub = group == 6, cmp = sub && a1 && a2;
        uint16_t operand = a2 && !cmp ? n : y;
        // Subtraction is addition with the operand inverted. SBC borrows
        // when carry is clear. CMP ignores carry and suppresses writeback.
        if (sub) operand = ~operand;
        unsigned in = a1 && !cmp ? carry : sub;
        uint32_t sum = (uint32_t)x + operand + in;
        value = sum;
        flag(g, OV, ((x ^ value) & (operand ^ value)) & 0x8000);
        flag(g, CY, sum > 0xffff);
        setSZ = true;
        if (cmp) dest = NO_WRITE;
    } else if ((group == 7 || group == 12) && n) {
        uint16_t mask = a2 ? n : y;
        if (group == 7) value = x & (a1 ? ~mask : mask);
        else value = a1 ? x ^ mask : x | mask;
        setSZ = true;
    } else if (group == 8) {
        uint16_t factor = a2 ? n : y;
        value = a1 ? (uint8_t)x * (uint8_t)factor : (int8_t)x * (int8_t)factor;
        setSZ = true;
    } else if (group == 10 || group == 15) {
        uint16_t imm = group == 10 ? bytes[0] << 1 : bytes[0] | (bytes[1] << 8);
        if (!a1 && !a2) {
            dest = n;
            value = group == 10 ? (int8_t)bytes[0] : imm;
        } else {
            dest = a1 ? n : NO_WRITE;
            value = y;
            if (!gsu_transfer(c, imm, !a1, false, &value)) return false;
        }
    } else if ((group == 13 || group == 14) && n < 15) {
        dest = n;
        value = group == 13 ? y + 1 : y - 1;
        setSZ = true;
    } else switch (op) {
        case 0x00: // STOP discards the prefetched instruction
            if (!(g->cfgr & 0x80)) {
                g->sfr |= GSU_IRQ;
                cart_irq(c, true);
            }
            g->sfr &= ~GSU_GO;
            dest = NO_WRITE;
            break;
        case 0x01: dest = NO_WRITE; break;
        case 0x02: // CACHE
            if (g->cbr != (pc & 0xfff0)) {
                g->cbr = pc & 0xfff0;
                g->valid = 0;
            }
            dest = NO_WRITE;
            break;
        case 0x03: case 0x96: case 0x97: // LSR, ASR/DIV2, ROR
            value = x >> 1;
            if (op == 0x96) {
                value |= x & 0x8000;
                if (a1 && x == 0xffff) value = 0;
            }
            if (op == 0x97 && carry) value |= 0x8000;
            flag(g, CY, x & 1);
            setSZ = true;
            break;
        case 0x04:
            value = (x << 1) | carry;
            flag(g, CY, x & 0x8000);
            setSZ = true;
            break;
        case 0x3c: // LOOP
            sign_zero(g, --g->r[12], sign);
            dest = g->r[12] ? 15 : NO_WRITE;
            value = g->r[13];
            break;
        case 0x3d: case 0x3e: case 0x3f:
            g->sfr = (flags & ~B) | ((op & 3) << 8);
            keep = true;
            dest = NO_WRITE;
            break;
#ifdef GSU_PIXELS
        case 0x4c:
            if (!gsu_pixel(g, a1, &value)) {
                g->timing.at = 0;
                return false;
            }
            if (a1) setSZ = true;
            else {
                g->r[1]++;
                dest = NO_WRITE;
            }
            break;
#endif
        case 0x4d: value = (x >> 8) | (x << 8); setSZ = true; break;
        case 0x4e:
            if (a1) g->por = x & 31;
            else color(g, x);
            dest = NO_WRITE;
            break;
        case 0x4f: value = ~x; setSZ = true; break;
        case 0x70: // MERGE tests selected bits in both lanes
            value = (g->r[7] & 0xff00) | (g->r[8] >> 8);
            flag(g, OV, value & 0xc0c0);
            flag(g, S, value & 0x8080);
            flag(g, CY, value & 0xe0e0);
            flag(g, Z, value & 0xf0f0);
            break;
        case 0x90:
            if (!gsu_transfer(c, g->ramaddr, true, false, &x)) return false;
            dest = NO_WRITE;
            break;
        case 0x91: case 0x92: case 0x93: case 0x94:
            dest = 11;
            value = pc + n;
            break;
        case 0x95: value = (int8_t)x; setSZ = true; break;
        case 0x98: case 0x99: case 0x9a: case 0x9b: case 0x9c: case 0x9d:
            dest = 15;
            value = a1 ? x : y;
            if (a1) {
                g->pbr = y & 127;
                g->cbr = value & 0xfff0;
                g->valid = 0;
            }
            break;
        case 0x9e: case 0xc0:
            value = op == 0x9e ? x & 255 : x >> 8;
            sign = 0x80;
            setSZ = true;
            break;
        case 0x9f: {
            uint32_t product = (int16_t)x * (int16_t)g->r[6];
            if (a1) g->r[4] = product;
            value = product >> 16;
            flag(g, CY, product & 0x8000);
            setSZ = true;
            break;
        }
        case 0xdf:
            if (!a2) color(g, g->romData);
            else if (a1) g->rombr = x & 127;
            else g->rambr = x & 1;
            dest = NO_WRITE;
            break;
        case 0xef:
            if (a1 && a2) value = (int8_t)g->romData;
            else if (a1) value = (x & 255) | (g->romData << 8);
            else if (a2) value = (x & 0xff00) | g->romData;
            else value = g->romData;
            break;
    }

    if (!keep) {
        g->src = g->dst = 0;
        g->sfr &= ~(B | ALT1 | ALT2);
    }
    if (setSZ) sign_zero(g, value, sign);
    if (dest != NO_WRITE) g->r[dest] = value;
    if (dest == 14) {
#ifdef GSU_TIMING
        gsu_rom_request(c);
#else
        unsigned a = ((unsigned)g->rombr << 16) | value;
        flag(g, GSU_R, !gsu_read(c, a, &g->romData));
#endif
    }
    if (dest != 15) g->r[15] = pc + 1;
    // The prefetched byte survives a taken branch or jump as its delay slot.
    g->pipeline = op ? bytes[count] : 1;
    return true;
}
