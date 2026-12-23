// Test-only callbacks for the pinned libretro build.
#include "snes9x.h"
#include "memmap.h"
#include "league-trace.h"
LeagueTrace league;
static uint8 observeRead(uint16 a) {
    return league_sample(a>=0xc000 ? 2 : 0, DSP4GetByte(a));
}
static void observeWrite(uint8 v, uint16 a) {
    bool first = DSP4.waiting4command && !DSP4.half_command && DSP4.out_index>=DSP4.out_count;
    league_sample(first ? 3 : 1, v);
    DSP4SetByte(v,a);
}
extern "C" LeagueTrace *observe_gear(void) {
    if (GetDSP!=DSP4GetByte || SetDSP!=DSP4SetByte) return nullptr;
    GetDSP=observeRead;
    SetDSP=observeWrite;
    return &league;
}
