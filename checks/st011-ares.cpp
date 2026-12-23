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
    match("sr", cpu.sr, r.sr);
    match("fa", cpu.flags[0], ref.flags.a);
    match("fb", cpu.flags[1], ref.flags.b);
    for (unsigned i=0; i<2048; i++)
        match("RAM", ram[2*i] | ram[2*i+1]<<8, ref.dataRAM[i]);
}

int main() {
    ref.revision = ares::uPD96050::Revision::uPD96050;
    ref.power();
    compare(0);
    uint8_t program[49152] = {0x12,0x34,0x56}, data[4096] = {0x47,0x89};
    program[49149]=0xfe; program[49150]=0xdc; program[49151]=0xba;
    data[4094]=0x76; data[4095]=0x98;
    upd_unpack(&rom,program,data);
    assert(rom.program[0]==0x563412 && rom.program[16383]==0xbadcfe);
    assert(rom.data[0]==0x8947 && rom.data[2047]==0x9876);
    puts("ST011 firmware unpack and reset comparison passed");
}
