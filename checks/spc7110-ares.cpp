// Test-only environment for the pinned, unmodified SPC7110 implementation.
// Only generated data and register operations enter this process.
#include <nall/nall.hpp>
#include <cstdio>
#include <cstdlib>
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n7=Natural<7>;
using n8=Natural<8>; using n16=Natural<16>; using n23=Natural<23>;
using n24=Natural<24>; using n32=Natural<32>; using n64=Natural<64>;
using i16=Integer<16>; using i32=Integer<32>;
using u32=uint32_t;
struct Thread {
    template<typename... T> void create(T...) {}
    static void destroy() {}
    void step(unsigned) {}
    void serialize(serializer&) {}
    template<class T> void synchronize(T&) {}
};
struct Cpu : Thread { std::vector<Thread*> coprocessors; } cpu;
struct Bus {
    static unsigned mirror(unsigned a,unsigned size) { return a & (size-1); }
} bus;
struct ReadableMemory {
    std::vector<uint8_t> bytes;
    void reset() {}
    unsigned size() const { return bytes.size(); }
    n8 read(unsigned a) { return bytes.at(a); }
    void write(unsigned a,n8 v) { bytes.at(a)=v; }
    void serialize(serializer&) {}
};
using WritableMemory=ReadableMemory;
#include "spc7110.hpp"
#include "spc7110.cpp"

int main() {
    spc7110.drom.bytes.resize(1<<20);
    if (fread(spc7110.drom.bytes.data(),1,1<<20,stdin)!=(1<<20)) return 1;
    spc7110.power();
    int op;
    while ((op=getchar())!=EOF) {
        int value=getchar();
        if (value==EOF) return 2;
        if (op==255) spc7110.main();
        else if (op&128) spc7110.write(0x4800+(op&63),value);
        else putchar(spc7110.read(0x4800+op,0));
    }
}
