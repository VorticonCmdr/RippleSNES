// Build only the pinned chip and queue logic. Substitute memory and time.
#include <cassert>
#include <cstdio>
#include <nall/nall.hpp>
#include "bsx_flash.h"
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n3=Natural<3>; using n4=Natural<4>;
using n6=Natural<6>; using n8=Natural<8>; using n16=Natural<16>; using n24=Natural<24>;
using n32=Natural<32>; using n48=Natural<48>; using u32=uint32_t;
struct Thread {};
namespace Node { struct Port {}; struct Peripheral {}; }
namespace VFS { struct Pak {}; }
struct { bool active(){return false;} } cpu;
struct { unsigned mirror(unsigned a,unsigned size){return a&(size-1);} } bus;
struct WritableMemory {
    uint8_t data[1048576];
    operator bool() const { return true; }
    unsigned size() const { return sizeof data; }
    n8 read(unsigned a) { return data[a]; }
    void write(unsigned a,n8 v){ data[a]=v; }
};
#include "flash.inc"
void BSMemoryCartridge::step(u32) {}
static BSMemoryCartridge chip;
static uint8_t bytes[1048576];
int main(){
    PackIO f={}; PackInfo info={};
    chip.ROM=0; chip.chip.vendor=0xb0; chip.chip.device=0x66a8;
    chip.writable(true);
    for(unsigned i=0;i<16;i++) {
        chip.blocks[i].locked=1; chip.blocks[i].erased=1;
        info.erased[i]=1;
    }
    info.locked=f.locks=65535;
    for(unsigned i=0;i<sizeof bytes;i++) chip.memory.data[i]=bytes[i]=i*37+121;
    unsigned checks=0;
    auto put=[&](unsigned v,unsigned a=0) {
        chip.write(a,v);
        flash_write(&f,&info,bytes,a,v,chip.writable());
    };
    auto compare=[&] {
        for(unsigned i=0;i<16;i++) for(unsigned j=0;j<=256;j++) {
            unsigned a=i*65536+(j==256?65535:j);
            assert(chip.read(a,0)==flash_read(&f,bytes,a));
            ++checks;
        }
    };
    for(unsigned cmd:{0xff,0x90,0x70,0x71,0x75}) { put(cmd); compare(); }
    for(unsigned i=0;i<256;i++) { put(0x74); put(255-i,i); }
    compare(); put(0x72); compare();
    put(0xe0); put(3); put(0);
    for(unsigned i=0;i<4;i++) put(42+i,254+i);
    compare(); put(0x72); compare();
    for(unsigned v:{0x38,0x99}) { put(v); put(0xd0); put(0x72); compare(); }
    put(0x97); put(0); put(0x70); compare(); put(0x50); compare();
    auto checkArray=[&] {
        compare(); put(0xff); compare();
        assert(!memcmp(bytes,chip.memory.data,sizeof bytes));
    };
    for(unsigned a:{0,1,65535,65536,1048575}) {
        put(0x40); put(0x5a,a); checkArray();
        put(0x10); put(0xff,a); checkArray();
        put(0xfb); put(0x23,a^1); put(0x45,a); checkArray();
    }
    put(0x0c); put(255,0); put(0,65500); checkArray();
    put(0x20); put(0); put(0x70); compare(); put(0x50);
    for(unsigned a:{0,0x50000,0xf0000}) {
        put(0x20); put(0xd0,a);
        flash_finish(&f,&info,bytes,true);
        checkArray();
        put(0x77); put(0xd0,a);
        chip.writable(false);
        put(0x10); put(0,a); checkArray();
        put(0x71); compare(); put(0x50); chip.writable(true);
    }
    put(0xa7); put(0xd0);
    while(f.busy) flash_finish(&f,&info,bytes,true);
    checkArray();
    printf("%u flash comparisons passed\n",checks);
}
