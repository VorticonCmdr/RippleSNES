// Isolate the two Snes9x stream register handlers from filesystem and RTC.
#include <cassert>
#include <cstdio>
#include <sstream>
#include "bsx_receiver.h"
using uint8=uint8_t;
using uint16=uint16_t;
constexpr int BSXPPUBASE=0x2180,OpenBus=0,TRUE=1,FALSE=0;
struct {
    uint8 PPU[32];
    int sat_pf_latch1_enable,sat_pf_latch2_enable,sat_dt_latch1_enable,sat_dt_latch2_enable;
    int out_index,sat_stream1_queue,sat_stream2_queue,sat_stream1_count,sat_stream2_count;
    bool sat_stream1_loaded,sat_stream2_loaded,sat_stream1_first,sat_stream2_first;
    std::istringstream sat_stream1,sat_stream2;
} BSX;
int S9xBSXGetRTC(){assert(false);return 0;}
void S9xBSXSetStream1(int) { BSX.sat_stream1_loaded=false; }
void S9xBSXSetStream2(int) { BSX.sat_stream2_loaded=false; }
#include "stream.inc"

int main(){
    Receiver r={};
    unsigned samples=0;
    for(unsigned channel=1;channel<=2;channel++) {
        unsigned base=channel==1?0x88:0x8e;
        auto put=[&](unsigned port,unsigned value) {
            S9xSetBSXPPU(value,0x2100+base+port);
            bs_port(&r,2,base+port,1,value,0,0,0);
        };
        auto get=[&](unsigned port) {
            auto result=S9xGetBSXPPU(0x2100+base+port);
            assert(result==bs_port(&r,2,base+port,0,0,0,0,0));
            ++samples;
        };
        std::string bytes;
        for(unsigned i=0;i<44;i++) bytes.push_back(channel*64+i);
        if(channel==1) {
            BSX.sat_stream1.str(bytes); BSX.sat_stream1_queue=2;
            BSX.sat_stream1_loaded=BSX.sat_stream1_first=true;
        } else {
            BSX.sat_stream2.str(bytes); BSX.sat_stream2_queue=2;
            BSX.sat_stream2_loaded=BSX.sat_stream2_first=true;
        }
        put(0,channel); put(1,0xc0);
        get(0); get(1); get(2); put(3,1); put(4,1);
        for(unsigned packet=0;packet<2;packet++) {
            get(2); get(3);
            for(unsigned i=0;i<22;i++) get(4);
            get(5); get(5);
        }
        get(2);
    }
    printf("%u receiver comparisons passed\n",samples);
}
