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

struct Access {
    uint32_t address, value;
    bool byte, write;
    bool operator==(const Access&) const = default;
};
static std::vector<Access> seen, expectedBus;

extern "C" uint32_t checked_read(St018Bus *b, uint32_t a, bool byte, uint32_t fetch) {
    auto v=st018_read(b,a,byte,fetch);
    seen.push_back({a,v,byte,false});
    return v;
}

extern "C" void checked_write(St018Bus *b, uint32_t a, bool byte, uint32_t v) {
    seen.push_back({a,byte?v&255:v,byte,true});
    st018_write(b,a,byte,v);
}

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
    struct { void synchronize(ARMDSP&) {} } cpu;
    void reset() { bridge={}; power(); }
    n8 read(n24,n8);
    void write(n24,n8);
    unsigned clocks;
    void (*clockHook)()=nullptr;
    void step(u32 n) override {
        if (clockHook) clockHook();
        clocks+=n;
    }
    void sleep() override;
    n32 rawGet(u32,n32);
    void rawSet(u32,n32,n32);
    n32 get(u32 mode,n32 a) override {
        auto v=rawGet(mode,a);
        if (!clockHook) expectedBus.push_back({a,v,!!(mode&Byte),false});
        return v;
    }
    void set(u32 mode,n32 a,n32 v) override {
        if (!clockHook) expectedBus.push_back({a,(mode&Byte)?unsigned(v)&255:unsigned(v),!!(mode&Byte),true});
        rawSet(mode,a,v);
    }
};
#define get rawGet
#define set rawSet
#include <coprocessor/armdsp/memory.cpp>
#undef set
#undef get
#include <coprocessor/armdsp/io.cpp>
}
static ares::ARMDSP ref;
static St018Bus bus;
static unsigned seed=135;
static uint32_t random32() {
    return seed=1664525u*seed+1013904223u;
}

#include "st018-cpu.hpp"
static void communication() {
    ref.reset();
    st018_bridge_reset(&bus);
    for (unsigned i=0;i<16384;i++) {
        unsigned r=random32(), v=r>>24, address=0x3800 | ((r>>8)&255);
        unsigned target=0x40000000 | ((r>>10)&0xfc);
        switch ((r>>4)&3) {
        case 0: ref.write(address,v); st018_host(&bus,address,true,v); break;
        case 1: assert(ref.read(address,0)==st018_host(&bus,address,false,0)); break;
        case 2: ref.set(ref.Word,target,v); st018_write(&bus,target,false,v); break;
        case 3: assert(ref.get(ref.Word,target)==st018_read(&bus,target,false,0)); break;
        }
        assert(ref.bridge.status()==bus.bridge.status && ref.bridge.reset==bus.bridge.reset);
        assert(ref.bridge.timerlatch==bus.bridge.latch && ref.bridge.timer==bus.bridge.timer);
    }
    st018_bridge_reset(&bus);
    st018_host(&bus,0x3802,true,1);
    st018_host(&bus,0x3803,true,2);
    st018_write(&bus,0x40000000,true,3);
    st018_write(&bus,0x40000010,true,0);
    assert(st018_host(&bus,0x38fd,false,0)==13);
    assert(st018_read(&bus,0x40000010,true,0)==2);
    assert(st018_host(&bus,0x3800,false,0)==3);
    assert(st018_host(&bus,0x3800,false,0)==0);
    st018_host(&bus,0x3802,false,0);
    assert(!bus.bridge.status);
    st018_write(&bus,0x40000024,false,0x101);
    st018_write(&bus,0x40000020,true,3);
    st018_write(&bus,0x4000002c,true,0);
    st018_timer(&bus,258);
    assert(bus.bridge.timer==1);
    st018_timer(&bus,2);
    assert(!bus.bridge.timer && bus.bridge.latch==259);
    puts("16384 mailbox and timer comparisons passed");
}

#include "st018-replay.hpp"
int main(int argc,char **argv) {
    if (argc==2 && !strcmp(argv[1],"--trace")) return replay();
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
    control(); arithmetic(); communication();
}
