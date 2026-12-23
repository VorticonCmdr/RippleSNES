// Test adapter only. Use the original ares fetch, decode and ARM bus sources.
extern "C" {
#include "arm6.h"
}
#include <cassert>
#include <cstdio>
#include <nall/nall.hpp>
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n3=Natural<3>; using n4=Natural<4>;
using n5=Natural<5>; using n7=Natural<7>; using n8=Natural<8>; using n11=Natural<11>;
using n12=Natural<12>; using n16=Natural<16>; using n24=Natural<24>;
using n32=Natural<32>; using n64=Natural<64>;
using i8=Integer<8>; using i11=Integer<11>; using i16=Integer<16>;
using i22=Integer<22>; using i24=Integer<24>; using i32=Integer<32>;
using b1=Boolean; using boolean=Boolean;
using u16=uint16_t; using u32=uint32_t;
#include "arm7tdmi.cpp"

namespace ares {
struct ARMDSP : ARM7TDMI {
    n8 programROM[131072],dataROM[32768],programRAM[16384];
    struct {
        struct { n8 data; bool ready; } cputoarm, armtocpu;
        n32 timer,timerlatch;
        bool ready,signal,reset;
        n8 status() const {
            return armtocpu.ready | signal<<2 | cputoarm.ready<<3 | ready<<7;
        }
    } bridge;
    unsigned clocks;
    void step(u32 n) override { clocks+=n; }
    void sleep() override;
    n32 get(u32,n32) override;
    void set(u32,n32,n32) override;
};
#include <coprocessor/armdsp/memory.cpp>
}
static ares::ARMDSP ref;
static St018Bus bus;
static unsigned seed=135;
static uint32_t random32() {
    return seed=1664525u*seed+1013904223u;
}

#include "st018-cpu.hpp"
int main() {
    ref.power();
    for(unsigned i=0;i<ST018_CODE;i++) ref.programROM[i]=bus.program[i]=random32()>>24;
    for(unsigned i=0;i<ST018_DATA;i++) ref.dataROM[i]=bus.data[i]=random32()>>24;
    ref.pipeline.fetch.instruction=0x5aa5e473;
    for(unsigned i=0;i<32768;i++) {
        unsigned a=random32(), v=random32(), mode=(i&1)?ref.Byte:ref.Word;
        if(i<64) a=(i>>3)*0x20000000u+((i&4)?0x1fffffffu:0)+(i&2);
        if ((a>>29)==2) a^=0x40000000; // bridge covered separately
        ref.set(mode,a,v);
        st018_write(&bus,a,i&1,v);
        auto actual=st018_read(&bus,a,i&1,0x5aa5e473);
        unsigned expected=ref.get(mode,a);
        if (actual!=expected) {
            fprintf(stderr,"Bus %08x: %08x != %08x\n",a,actual,expected);
            abort();
        }
    }
    for(unsigned i=0;i<ST018_RAM;i++) assert(bus.ram[i]==ref.programRAM[i]);
    puts("32768 ARM bus comparisons passed");
    control();
}
