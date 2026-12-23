// One byte per operation. 0..15 write, 16 reads, 17 advances one second.
#ifdef ARES
#include <nall/nall.hpp>
#include <cstdio>
using namespace nall;
using n1=Natural<1>; using n2=Natural<2>; using n3=Natural<3>;
using n4=Natural<4>; using n8=Natural<8>; using n21=Natural<21>;
using n24=Natural<24>; using n32=Natural<32>; using n64=Natural<64>;
using u32=uint32_t;
struct Thread {
    template<typename... T> void create(T...) {}
    static void destroy() {}
    void step(unsigned) {}
    void serialize(serializer&) {}
    template<class T> void synchronize(T&) {}
};
struct Cpu : Thread { std::vector<Thread*> coprocessors; } cpu;
namespace Node {
  struct Component { struct RealTimeClock {}; };
  struct Object { Object* operator->(){return this;} template<class T> T append(const char*) {return {};} };
}
using n12=Natural<12>; using s32=int32_t;
#include "sharprtc.hpp"
#include "sharprtc.cpp"
#else
#include <cstdio>
#include <ctime>
#include <algorithm>
#include <limits>
unsigned max(unsigned a,unsigned b){return std::max(a,b);}
unsigned min(unsigned a,unsigned b){return std::min(a,b);}
using uint8=unsigned char;
static uint8 digits[20], cpu_regs_mdr;
static time_t clock_seconds;
#define memory_cartrtc_read(i) digits[i]
#define memory_cartrtc_write(i,v) digits[i]=(v)
#define time(p) clock_seconds
#include "srtcemu.h"
#include "srtcemu.cpp"
#undef time
#endif

int main() {
#ifdef ARES
    sharprtc.initialize();
    sharprtc.power();
#else
    SRTC clock;
    clock.power();
#endif
    int op;
    while ((op=getchar())!=EOF) {
#ifdef ARES
        if (op==17) sharprtc.tickSecond();
        else if (op==16) putchar(sharprtc.read(0,0));
        else sharprtc.write(1,op);
#else
        if (op==17) { clock_seconds++; clock.update_time(); }
        else if (op==16) putchar(clock.mmio_read(0x2800));
        else clock.mmio_write(0x2801,op);
#endif
    }
}
