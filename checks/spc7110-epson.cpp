// Test-only ares Epson RTC adapter. Commands 64 and 65 advance oscillator
// ticks and calendar seconds. Bit 7 selects a register write.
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
#include "epsonrtc.hpp"
#include "epsonrtc.cpp"
int main() {
    epsonrtc.initialize();
    epsonrtc.power();
    epsonrtc.rtcWrite(15,4);
    epsonrtc.clocks = 0x10000;
    int op;
    while ((op=getchar())!=EOF) {
        int value=getchar();
        if (value==EOF) return 2;
        if(op==64) while(value--) epsonrtc.main();
        else if(op==65) while(value--) epsonrtc.tick();
        else if(op&128) epsonrtc.write(op&3,value);
        else putchar(epsonrtc.read(op&3,0));
    }
}
