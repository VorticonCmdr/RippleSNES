// Test-only adapter. Compile the original processor in its own namespace.
extern "C" {
#include "upd96050.h"
}
#include <cassert>
#include <cstdio>
#include <nall/nall.hpp>
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n4=Natural<4>;
using n8=Natural<8>; using n9=Natural<9>; using n11=Natural<11>;
using n12=Natural<12>; using n14=Natural<14>; using n16=Natural<16>;
using n24=Natural<24>; using i16=Integer<16>; using i32=int32_t;
using u32=uint32_t; using boolean=Boolean;
#include "upd96050.hpp"
namespace ares {
#include "instructions.cpp"
#include "memory.cpp"
#include "power.hpp" // includes the closing namespace brace

static ares::uPD96050 ref;
static UpdRom rom;
static UpdCpu cpu;
static uint8_t ram[4096];

static void compare(unsigned step) {
    auto &r = ref.regs;
    auto match = [step](const char *name, uint16_t a, uint16_t b) {
        if (a == b) return;
        fprintf(stderr, "Step %u %s: %04x != %04x\n", step, name, a, b);
        abort();
    };
#define CHECK(field) match(#field, cpu.field, r.field)
    CHECK(pc); CHECK(dp); CHECK(rp); CHECK(sp); CHECK(tr); CHECK(trb);
    CHECK(so); CHECK(si); CHECK(dr); CHECK(k); CHECK(l); CHECK(m); CHECK(n);
    for (unsigned j=0; j<16; j++) CHECK(stack[j]);
#undef CHECK
    match("a", cpu.acc[0], r.a);
    match("b", cpu.acc[1], r.b);
    match("sr", cpu.sr, (uint32_t)r.sr | ((unsigned)r.sr.drs<<12));
    match("fa", cpu.flags[0], ref.flags.a);
    match("fb", cpu.flags[1], ref.flags.b);
    for (unsigned i=0; i<2048; i++)
        match("RAM", ram[2*i] | ram[2*i+1]<<8, ref.dataRAM[i]);
}

static unsigned steps;
static void run(unsigned op) {
    ref.programROM[cpu.pc] = rom.program[cpu.pc] = op;
    ref.exec();
    upd_step(&cpu, &rom, ram);
    compare(++steps);
}

static unsigned jump(unsigned code, unsigned address) {
    return 0x800000 | code<<13 | (address&2047)<<2 | ((address>>11)&3);
}

static unsigned load(unsigned dst, unsigned value) {
    return 0xc00000 | ((value & 65535)<<6) | dst;
}

#include "st011-replay.hpp"

int main(int argc, char **argv) {
    ref.revision = ares::uPD96050::Revision::uPD96050;
    ref.power();
    if (argc==2 && !strcmp(argv[1],"--trace")) return replay();
    compare(0);
    uint8_t program[49152] = {0x12,0x34,0x56}, data[4096] = {0x47,0x89};
    program[49149]=0xfe; program[49150]=0xdc; program[49151]=0xba;
    data[4094]=0x76; data[4095]=0x98;
    upd_unpack(&rom,program,data);
    assert(rom.program[0]==0x563412 && rom.program[16383]==0xbadcfe);
    assert(rom.data[0]==0x8947 && rom.data[2047]==0x9876);
    for (unsigned i=0; i<2048; i++) ref.dataROM[i] = rom.data[i];
    run(jump(0x101,0x1fff));
    assert(cpu.pc==0x3fff);
    run(load(4,0xffff));
    assert(!cpu.pc && cpu.dp==2047);
    run(jump(0x141,0x1234));
    assert(cpu.sp==1 && cpu.stack[0]==1 && cpu.pc==0x3234);
    run(0x400000);
    assert(!cpu.sp && cpu.pc==1);
    for (unsigned i=0;i<33;i++) run(jump(0x140|(i&1),i*513));
    for (unsigned i=0;i<33;i++) run(0x400000);
    for (unsigned j=0;j<4;j++) {
        cpu.flags[0] = j&1 ? 63 : 0;
        cpu.flags[1] = j&2 ? 63 : 0;
        ref.flags.a=cpu.flags[0]; ref.flags.b=cpu.flags[1];
        run(load(4,j*5));
        if (j==2) run(load(6,123));
        for (unsigned code=0;code<512;code++) run(jump(code,code*31));
        for (unsigned dst=0;dst<16;dst++) run(load(dst,0xffff-dst*j));
    }
    ref.power();
    cpu={};
    compare(++steps);
    run(load(1,0x7fff));
    run(0x090013); // increment A while copying the previous A to TR
    assert(cpu.acc[0]==0x8000 && cpu.tr==0x7fff && cpu.flags[0]==51);
    run(load(10,0x8000));
    run(load(13,0x8000));
    assert(cpu.m==0x8000 && !cpu.n);
    run(load(4,2047));
    run(load(15,0x4321));
    run(load(5,0));
    run(0x21f3);
    assert(cpu.tr==0x4321 && cpu.rp==2047 && cpu.dp==0xf0);
    run(0x21f4);
    assert(!cpu.dp);
    // Exhaust the arithmetic, source, destination and accumulator fields.
    for (unsigned i=0; i<32768; i++)
        run(((i>>13)<<20) | (((i>>8)&31)<<15) | (i&255));
    unsigned seed = 115;
    for (unsigned i=0;i<50000;i++) {
        seed=1664525u*seed+1013904223u;
        run(seed>>8);
    }
    ref.power();
    cpu={};
    run(load(6,0xabcd));
    assert(upd_port(&cpu,1,0,0)==0x80);
    assert(upd_port(&cpu,0,0,0)==ref.readDR());
    assert(upd_port(&cpu,1,0,0)==0x90);
    upd_port(&cpu,0,1,0x55);
    ref.writeDR(0x55);
    assert(cpu.dr==0x55cd && !cpu.sr);
    compare(++steps);
    for (unsigned i=0;i<8192;i++) {
        seed=1664525u*seed+1013904223u;
        uint8_t v=seed>>8;
        switch ((seed>>24)&7) {
        case 0: ref.writeDR(v); upd_port(&cpu,0,1,v); break;
        case 1: assert(upd_port(&cpu,0,0,0)==ref.readDR()); break;
        case 2: ref.writeSR(v); upd_port(&cpu,1,1,v); break;
        case 3: assert(upd_port(&cpu,1,0,0)==ref.readSR()); break;
        case 4: run(load(7,seed)); continue;
        case 5: run(load(6,seed)); continue;
        case 6: run(0x83); continue;
        case 7: run(0x93); continue;
        }
        compare(++steps);
    }
    printf("ST011 %u processor comparisons passed\n",steps);
}
