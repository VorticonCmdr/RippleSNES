// Test-only callbacks for the pinned libretro build.
#include "snes9x.h"
#include "memmap.h"
#include "league-trace.h"
LeagueTrace league;
static uint8 observeRead(uint16 a) {
    return league_sample(a>=0xc000 ? 2 : 0, DSP3GetByte(a));
}
static void observeWrite(uint8 v, uint16 a) {
    bool first = DSP3.SR==0x84 && DSP3.DR==128;
    league_sample(first ? 3 : 1, v);
    DSP3SetByte(v,a);
}
extern "C" LeagueTrace *observe_gear(void) {
    if (GetDSP!=DSP3GetByte || SetDSP!=DSP3SetByte) return nullptr;
    GetDSP=observeRead;
    SetDSP=observeWrite;
    return &league;
}
