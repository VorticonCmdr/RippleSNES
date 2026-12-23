// Test-only wrapper. The pinned checkout supplies the actual interpreter.
extern "C" {
#include "cx4.h"
#ifdef CX4_CACHE
#include "cx4_table.h"
#endif
}
#include <nall/nall.hpp>
using namespace nall;
using b1 = Boolean;
using n1 = Natural<1>; using n2 = Natural<2>; using n3 = Natural<3>;
using n4 = Natural<4>; using n5 = Natural<5>; using n6 = Natural<6>; using n7 = Natural<7>;
using n8 = Natural<8>; using n9 = Natural<9>; using n10 = Natural<10>;
using n12 = Natural<12>; using n15 = Natural<15>; using n16 = Natural<16>;
using n23 = Natural<23>; using n24 = Natural<24>; using n48 = Natural<48>;
using i8 = Integer<8>; using i16 = Integer<16>; using i24 = Integer<24>; using i48 = Integer<48>;
#include "hg51b.cpp"

struct Oracle : ares::HG51B {
    unsigned cycles;
    void step(u32 n) override { cycles += n; }
    bool isROM(n24) override { return false; }
    bool isRAM(n24) override { return false; }
    n8 read(n24) override { abort(); }
    void write(n24, n8) override { abort(); }

    // One cached word, empty external bus, no page crossing.
    void check(unsigned op, unsigned seed) {
        Cx4 d{};
        auto& cpu = d.cpu;
        power();
        auto next = [&]() { seed = seed * 1664525u + 1013904223u; return seed >> 8; };
        r.a = cpu.a = next();
        r.ram = cpu.ram = next();
        r.dpr = cpu.dpr = next();
        r.mdr = cpu.mdr = next();
        r.mar = cpu.mar = next();
        r.pb = cpu.pb = next() & 32767;
        r.p = cpu.p = next() & 32767;
        r.pc = cpu.pc = next() % 254;
        r.rom = cpu.rom = next();
        cpu.lo = next();
        cpu.hi = next();
        r.mul = ((uint64_t)cpu.hi << 24) | cpu.lo;
        cpu.flags = next() & 15;
        r.n = !!(cpu.flags & 8);
        r.z = !!(cpu.flags & 4);
        r.c = !!(cpu.flags & 2);
        r.v = !!(cpu.flags & 1);
        for (unsigned i = 0; i < 8; ++i) stack[i] = cpu.stack[i] = next() & 0x7fffff;
        for (unsigned i = 0; i < 16; ++i) {
            unsigned x = next();
            r.gpr[i] = x;
            for (unsigned j = 0; j < 3; ++j) d.gpr[3*i+j] = x >> (8*j);
        }
        for (unsigned i = 0; i < 3072; ++i) dataRAM[i] = d.ram[i] = i * 19 + seed;
        cpu.running = true;
        io.halt = 0;
        io.cache.address[0] = r.pb * 512;
        programRAM[0][r.pc] = op;
        cycles = 0;
        execute();
        auto elapsed = cx4_execute(&d, op);
        auto verify = [&](bool ok, const char* field) {
            if (ok) return;
            fprintf(stderr, "Opcode %04X differs in %s\n", op, field);
            abort();
        };
#define MATCH(name) verify(cpu.name == r.name, #name)
        MATCH(a); MATCH(mdr); MATCH(mar); MATCH(dpr); MATCH(rom); MATCH(ram);
        MATCH(pb); MATCH(p); MATCH(pc);
#undef MATCH
        verify(cpu.running == !io.halt, "halt");
        verify(cpu.flags == (r.n * 8 + r.z * 4 + r.c * 2 + r.v), "flags");
        verify(((uint64_t)cpu.hi << 24 | cpu.lo) == r.mul, "mul");
        verify(elapsed == cycles, "cycles");
        for (unsigned i = 0; i < 8; ++i) verify(cpu.stack[i] == stack[i], "stack");
        for (unsigned i = 0; i < 48; ++i)
            verify(d.gpr[i] == r.gpr[i/3].byte(i%3), "GPR");
        for (unsigned i = 0; i < 3072; ++i) verify(d.ram[i] == dataRAM[i], "RAM");
    }
};

extern "C" void check_cx4_reference() {
    static Oracle oracle;
#ifdef CX4_CACHE
    for (unsigned i = 0; i < 1024; ++i) oracle.dataROM[i] = cx4_table[i];
#endif
    unsigned count = 0;
    for (unsigned op = 0; op < 65536; ++op) {
#ifndef CX4_CACHE
        if ((op & 0xf800) == 0x7000) continue;
#endif
        oracle.check(op, op);
        ++count;
    }
    printf("PASS %u single-word comparisons with ares HG51B\n", count);
}
