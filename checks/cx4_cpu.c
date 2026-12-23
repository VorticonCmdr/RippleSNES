#include "cx4.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

enum { MOD = 1 << 24, MASK = MOD - 1 };

static int signed_value(unsigned x) {
    return x < MOD/2 ? (int)x : (int)x - MOD;
}

static void pair(Cx4 *d, unsigned x, unsigned y) {
    Cx4Cpu *r = &d->cpu;
    r->running = true;
    r->pc = 0;
    r->a = y;
    cx4_execute(d, 0xe06f);
    r->a = x;
    cx4_execute(d, 0x98ff); // aliased R15
    int64_t product = (int64_t)signed_value(x) * signed_value(y);
    assert(r->a == x && r->lo == (product & MASK) && r->hi == ((uint64_t)product >> 24 & MASK));
    const unsigned ops[] = {0x806f, 0x907f, 0x886f, 0x506f, 0x487f};
    const unsigned scales[] = {1, 2, 256, 65536};
    for (unsigned i = 0; i < 5; ++i) for (unsigned j = 0; j < 4; ++j) {
        unsigned a = x * scales[j] % MOD, b = y;
        if (i == 2 || i == 4) { b = a; a = y; }
        int z = (int)a + (i ? -(int)b : (int)b);
        unsigned value = (z + MOD) % MOD;
        unsigned flags = (i ? z >= 0 : z >= MOD) ? CX4_C : 0;
        if (value >= MOD/2) flags |= CX4_N;
        if (!value) flags |= CX4_Z;
        if (a / (MOD/2) == b / (MOD/2) && a / (MOD/2) != value / (MOD/2)) flags |= CX4_V;
        r->a = x;
        cx4_execute(d, ops[i] + j * 256);
        assert(r->a == (i >= 3 ? x : value) && r->flags == flags);
    }
}

static void shifts(Cx4 *d) {
    Cx4Cpu *r = &d->cpu;
    for (unsigned n = 0; n < 256; ++n) {
        r->pc = 0;
        r->a = 0x123400 + n;
        cx4_execute(d, 0xe060);
        for (unsigned op = 0; op < 4; ++op) {
            unsigned x = 0x80a931;
            unsigned count = n % 32;
            for (unsigned i = 0; count <= 24 && i < count; ++i) {
                if (!op) x /= 2;
                if (op == 1) x = x / 2 + MOD/2;
                if (op == 2) x = x / 2 + (x % 2) * (MOD/2);
                if (op == 3) x = (x * 2) % MOD;
            }
            for (unsigned imm = 0; imm <= 1; ++imm) {
                r->a = 0x80a931;
                r->flags = 3;
                cx4_execute(d, 0xc000 + 0x800 * op + (imm ? 0x400 + n : 0x60));
                assert(r->a == x && r->flags == (3 | (x == 0 ? 4 : x >= MOD/2 ? 8 : 0)));
            }
        }
    }
}

static void branches(Cx4 *d) {
    const unsigned mask[] = {0, 4, 2, 8, 1};
    Cx4Cpu *r = &d->cpu;
    for (unsigned flags = 0; flags < 16; ++flags) {
        for (unsigned i = 0; i < 5; ++i) for (unsigned form = 0; form < 8; ++form) {
            *r = (Cx4Cpu){.flags = flags, .running = true, .pc = 15, .pb = 10, .p = 0x1234};
            bool take = !i || (flags & mask[i]);
            unsigned op = 0x0842 + i * 1024 + (form & 3) * 256 + (form >= 4 ? 0x2000 : 0);
            assert(cx4_execute(d, op) == (take ? 3 : 1));
            assert(r->pc == (take ? 0x42 : 16) && r->pb == (take && (form & 2) ? 0x1234 : 10));
            assert(r->stack[0] == (take && form >= 4 ? 0xa10 : 0));
        }
        for (unsigned i = 0; i < 8; ++i) {
            r->pc = 55;
            bool skip = ((flags >> (i / 2)) & 1) == (i % 2);
            assert(cx4_execute(d, 0x24fe + (i / 2) * 256 + i % 2) == 1 + skip);
            assert(r->pc == 56 + skip);
        }
    }
    for (int i = 0; i < 10; ++i) {
        r->pc = i;
        r->pb = 100 + i;
        cx4_execute(d, 0x2800);
    }
    for (int i = 9; i >= 2; --i) {
        assert(cx4_execute(d, 0x3c00) == 3);
        assert(r->pc == i + 1 && r->pb == 100 + i);
    }
    cx4_execute(d, 0x3c00);
    assert(!r->pc && !r->pb);
}

void check_cx4_cpu(Snes *s) {
    Cx4 *d = s->cart->deviceState;
    const unsigned values[] = {0,1,2,127,128,255,256,0x7fff,0x8000,0x7fffff,0x800000,0x800001,0xfffffe,MASK};
    for (unsigned i = 0; i < sizeof values / sizeof *values; ++i)
        for (unsigned j = 0; j < sizeof values / sizeof *values; ++j)
            pair(d, values[i], values[j]);
    shifts(d);
    branches(d);
    for (unsigned i = 0; i < 4096; ++i) {
        d->cpu.pc = 0;
        d->cpu.a = i;
        d->cpu.ram = 0x123456;
        cx4_execute(d, 0xe900);
        assert(d->ram[i < 3072 ? i : i - 1024] == 0x34);
        d->cpu.dpr = (i - 1) & MASK;
        cx4_execute(d, 0x6e01);
        assert(d->cpu.ram == 0x343456);
    }
    for (unsigned op = 0; op <= 65535; ++op) {
        d->cpu = (Cx4Cpu){.a = MASK, .running = true, .pc = 0x21};
        unsigned elapsed = cx4_execute(d, op);
        assert(elapsed >= 1 && elapsed <= 3);
        assert(d->cpu.a <= MASK && d->cpu.p < 32768 && d->cpu.flags <= 15);
    }
    snes_reset(s, true);
    assert(!d->cpu.running && !cx4_execute(d, 0x6401) && !d->cpu.a);
    puts("PASS CX4 arithmetic, shifts, branches, stack overflow, RAM aliases and all 65536 encodings");
}
