// Test-only observer for the independently built Snes9x library.
#include "snes9x.h"
#include "memmap.h"
#include "seta.h"
#include "league-trace.h"
LeagueTrace league;

static void observeWrite(uint32 address, uint8 value) {
    if ((address & 0x80fff) == 0x80021 && ST010.control_enable && (value & 128))
        league_sample(ST010.op_reg, value);
    S9xSetST010(address, value);
}
extern "C" LeagueTrace *observe_st010(void) {
    if (SetSETA != S9xSetST010) return nullptr;
    SetSETA = observeWrite;
    return &league;
}
