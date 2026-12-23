// Test-only Snes9x observer. Capture command boundaries as well as payloads.
#include "snes9x.h"
#include "memmap.h"
#include "league-trace.h"
LeagueTrace league;

static uint8 observeRead(uint16 a) {
    return league_sample(a < 0x8000 ? 4 : 0, DSP2GetByte(a));
}
static void observeWrite(uint8 v, uint16 a) {
    league_sample(a < 0x8000 ? 5 : DSP2.waiting4command ? 3 : 1, v);
    DSP2SetByte(v, a);
}
extern "C" LeagueTrace *observe_dungeon(void) {
    if (GetDSP != DSP2GetByte || SetDSP != DSP2SetByte) return nullptr;
    GetDSP = observeRead;
    SetDSP = observeWrite;
    return &league;
}
