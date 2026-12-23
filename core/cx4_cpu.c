// Hitachi HG51B instruction semantics. References and open questions in
// docs/g54.md. See ares.license.txt for the ares HG51B reference notice.
#include "cx4.h"
#include <stddef.h>
#ifdef CX4_CACHE
#include "cx4_table.h"
#endif

enum { MASK = 0xffffff, SIGN = 0x800000 };

void cx4_cpu_state(Cx4Cpu *r, StateHandler *sh) {
    sh_handleInts(sh, &r->a, &r->hi, &r->lo, &r->mdr, &r->mar, &r->rom, &r->ram, &r->dpr, NULL);
    for (unsigned i = 0; i < 8; ++i) sh_handleInts(sh, &r->stack[i], NULL);
    sh_handleWords(sh, &r->pb, &r->p, NULL);
    sh_handleBytes(sh, &r->pc, &r->flags, NULL);
    sh_handleBools(sh, &r->running, NULL);
}

static unsigned reg_read(Cx4 *d, unsigned id) {
    static const unsigned constants[] = {
        0, MASK, 0x00ff00, 0xff0000, 0x00ffff, 0xffff00, SIGN, SIGN-1,
        0x008000, 0x007fff, 0xff7fff, 0xffff7f, 0x010000, 0xfeffff, 0x000100, 0x00feff
    };
    id &= 127;
    if (id >= 0x60) {
        const uint8_t *p = d->gpr + 3 * (id & 15);
        return p[0] | p[1] << 8 | p[2] << 16;
    }
    if (id >= 0x50) return constants[id & 15];
    Cx4Cpu *r = &d->cpu;
    switch (id) {
        case 1: return r->hi;
        case 2: return r->lo;
        case 3: return r->mdr;
        case 8: return r->rom;
        case 12: return r->ram;
        case 0x13: return r->mar;
        case 0x1c: return r->dpr;
        case 0x20: return r->pc;
        case 0x28: return r->p;
#ifdef CX4_TIMING
        case 0x2e: case 0x2f: cx4_bus(d, id & 1, false); return 0;
#endif
        default: return 0;
    }
}

static void reg_write(Cx4 *d, unsigned id, unsigned value) {
    id &= 127;
    if (id >= 0x60) {
        uint8_t *p = d->gpr + 3 * (id & 15);
        p[0] = value;
        p[1] = value >> 8;
        p[2] = value >> 16;
        return;
    }
    Cx4Cpu *r = &d->cpu;
    switch (id) {
        case 1: r->hi = value; break;
        case 2: r->lo = value; break;
        case 3: r->mdr = value; break;
        case 8: r->rom = value; break;
        case 12: r->ram = value; break;
        case 0x13: r->mar = value; break;
        case 0x1c: r->dpr = value; break;
        case 0x20: r->pc = value; break;
        case 0x28: r->p = value & 0x7fff; break;
#ifdef CX4_TIMING
        case 0x2e: case 0x2f: cx4_bus(d, id & 1, true); break;
#endif
    }
}

static unsigned nz(Cx4Cpu *r, unsigned value) {
    value &= MASK;
    r->flags = (r->flags & (CX4_C | CX4_V)) | (!value ? CX4_Z : (value & SIGN) ? CX4_N : 0);
    return value;
}

static unsigned arithmetic(Cx4Cpu *r, unsigned x, unsigned y, bool add) {
    unsigned result = add ? x + y : x - y;
    r->flags = (add ? result > MASK : x >= y) ? CX4_C : 0;
    // Both operations use the same sign test in the ares HG51B model.
    if (~(x ^ y) & (x ^ result) & SIGN) r->flags |= CX4_V;
    return nz(r, result);
}

static int64_t signed24(unsigned x) {
    return (int64_t)(x ^ SIGN) - SIGN;
}

static void alu(Cx4Cpu *r, unsigned op, unsigned arg) {
    static const uint8_t shifts[] = {0, 1, 8, 16};
    unsigned x = (r->a << shifts[op >> 8 & 3]) & MASK;
    unsigned s = arg & 31;
    if (s > 24) s = 0;
    switch (op & 0xf800) {
        case 0x4800: arithmetic(r, arg, x, false); break;
        case 0x5000: arithmetic(r, x, arg, false); break;
        case 0x8000: r->a = arithmetic(r, x, arg, true); break;
        case 0x8800: r->a = arithmetic(r, arg, x, false); break;
        case 0x9000: r->a = arithmetic(r, x, arg, false); break;
        case 0x9800: {
            uint64_t product = signed24(r->a) * signed24(arg);
            r->lo = product & MASK;
            r->hi = (product >> 24) & MASK;
            break;
        }
        case 0xa000: r->a = nz(r, ~(x ^ arg)); break;
        case 0xa800: r->a = nz(r, x ^ arg); break;
        case 0xb000: r->a = nz(r, x & arg); break;
        case 0xb800: r->a = nz(r, x | arg); break;
        case 0xc000: r->a = nz(r, r->a >> s); break;
        case 0xc800: r->a = nz(r, signed24(r->a) >> s); break;
        case 0xd000: r->a = nz(r, (r->a >> s) | (r->a << (24 - s))); break;
        case 0xd800: r->a = nz(r, r->a << s); break;
    }
}

static void advance(Cx4 *d) {
    ++d->cpu.pc;
#ifdef CX4_CACHE
    if (!d->cpu.pc) {
        if (d->io[8] || (d->io[12] & 2)) d->cpu.running = false;
        else {
            d->cpu.pb = d->cpu.p;
            d->io[8] = 1;
            d->rollover = true;
        }
    }
#endif
}

// Return processor cycles including the fetch. The isolated probe supplies
// the instruction word and keeps both console time and the SNES CPU frozen.
unsigned cx4_execute(Cx4 *d, uint16_t op) {
    Cx4Cpu *r = &d->cpu;
    if (!r->running) return 0;
    advance(d);
    unsigned sub = op >> 8 & 3;
    uint8_t imm = op;
    unsigned group = op & 0xf800;
    if ((group >= 0x8000 && group < 0xe000) || group == 0x4800 || group == 0x5000) {
        alu(r, op, op & 0x400 ? imm : reg_read(d, imm));
    } else if ((op & 0xdfff) >= 0x0800 && (op & 0xdfff) < 0x1c00) {
        static const uint8_t conditions[] = {0, CX4_Z, CX4_C, CX4_N, CX4_V};
        unsigned flag = conditions[((op >> 10) & 7) - 2];
        if (flag && !(r->flags & flag)) return 1;
        if (op & 0x2000) {
            for (unsigned i = 7; i; --i) r->stack[i] = r->stack[i-1];
            r->stack[0] = (r->pb << 8) | r->pc;
        }
        if (op & 0x200) r->pb = r->p;
        r->pc = imm;
        return 3;
    } else switch (op & 0xfc00) {
#ifdef CX4_TIMING
        case 0x1c00: d->clock.wait = d->clock.busWait != 0; break;
#endif
        case 0x2400:
            if (((r->flags >> sub) & 1) == (imm & 1)) {
                advance(d);
                return 2;
            }
            break;
        case 0x3c00:
            r->pc = r->stack[0];
            r->pb = r->stack[0] >> 8;
            for (unsigned i = 0; i < 7; ++i) r->stack[i] = r->stack[i+1];
            r->stack[7] = 0;
            return 3;
        case 0x4000: r->mar = (r->mar + 1) & MASK; break;
        case 0x5800:
            if (sub == 1) r->a = nz(r, (r->a & 255) | ((r->a & 128) ? 0xffff00 : 0));
            if (sub == 2) r->a = nz(r, (r->a & 65535) | ((r->a & 32768) ? 0xff0000 : 0));
            break;
        case 0x6000: case 0x6400: {
            unsigned value = op & 0x400 ? imm : reg_read(d, sub == 3 ? 0x60 | (imm & 15) : imm);
            if (!sub) r->a = value;
            if (sub == 1) r->mdr = value;
            if (sub == 2) r->mar = value;
            if (sub == 3) r->p = value & 0x7fff;
            break;
        }
        case 0x6800: case 0x6c00: case 0xe800: case 0xec00: {
            if (sub == 3) break;
            unsigned address = (op & 0x400 ? r->dpr + imm : r->a) & 0xfff;
            if (address >= 0xc00) address -= 0x400;
            unsigned shift = 8 * sub;
            if (op & 0x8000) d->ram[address] = r->ram >> shift;
            else r->ram = (r->ram & ~(255u << shift)) | (d->ram[address] << shift);
            break;
        }
#ifdef CX4_CACHE
        case 0x7000: r->rom = cx4_table[r->a & 1023]; break;
        case 0x7400: r->rom = cx4_table[op & 1023]; break;
#endif
        case 0x7c00:
            if (!sub) r->p = (r->p & 0x7f00) | imm;
            if (sub == 1) r->p = (r->p & 255) | ((imm & 127) << 8);
            break;
        case 0xe000:
            if (sub < 2) reg_write(d, imm, sub ? r->mdr : r->a);
            break;
        case 0xf000: {
            unsigned id = 0x60 | (imm & 15);
            unsigned value = reg_read(d, id);
            reg_write(d, id, r->a);
            r->a = value;
            break;
        }
        case 0xf800: r->a = r->p = r->ram = r->dpr = 0; break;
        case 0xfc00: r->running = false; break;
    }
    return 1;
}
