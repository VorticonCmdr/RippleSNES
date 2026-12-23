// Observe which chip and physical offset the pinned controller selects.
#include <cassert>
#include <cstdio>
#include <nall/nall.hpp>
#include "bsx_map.h"
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n8=Natural<8>; using n24=Natural<24>;
struct Bus {
    unsigned mirror(unsigned a,unsigned size) { return a&(size-1); }
} bus;
Window seen;
struct Memory {
    unsigned owner;
    unsigned size() const { return owner==MCC_PSRAM?524288:1048576; }
    void reset() {}
    void serialize(serializer&) {}
    n8 read(unsigned a,n8 data=0) { seen={owner,a}; return data; }
    void write(unsigned a,n8 data) { read(a,data); }
    void writable(bool) {}
};
using ReadableMemory=Memory;
using WritableMemory=Memory;
Memory bsmemory{MCC_PACK};
#include "mcc.hpp"
#include "mcc.cpp"

int main() {
    mcc.rom.owner=MCC_ROM;
    mcc.psram.owner=MCC_PSRAM;
    mcc.power();
    Mcc model{MCC_RESET,MCC_RESET};
    unsigned samples=0;
    for(unsigned config=0;config<4096;config++) {
        for(unsigned port=2;port<=13;port++) {
            unsigned v=(config>>(port-2)&1)<<7;
            mcc.write(port*65536+0x5fff,v);
            mcc_write(&model,port,v);
        }
        for(unsigned v:{0,128}) {
            mcc.write(0xe5000,v);
            mcc_write(&model,14,v);
            for(unsigned p=0;p<16;p++)
                assert(mcc.read(p*65536+0x5000,0)==((model.active>>p&1)<<7));
        }
        // Every register combination, both ends of all windows, both halves.
        for(unsigned b=0;b<256;b++) for(unsigned a:{0,0x5fff,0x6000,0x7fff,0x8000,0xffff}) {
            if(b==126 || b==127 || ((b&127)<64 && a<0x6000)) continue;
            unsigned address=(b<<16)|a;
            Window w=mcc_window(model.active,address);
            seen={};
            mcc.mcuRead(address,0);
            assert(seen.owner==w.owner && seen.offset==w.offset);
            ++samples;
            seen={};
            mcc.mcuWrite(address,0x55);
            if(w.owner==MCC_ROM || (w.owner==MCC_PACK && !(model.active&4096))) w={};
            assert(seen.owner==w.owner && seen.offset==w.offset);
            ++samples;
        }
    }
    printf("%u MCC bus comparisons passed\n",samples);
}
