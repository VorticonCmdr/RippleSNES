// LakeSnes accounts for DRAM refresh once per bus access before clock_advance.
// The original snes_runCycle handles every event tick.
#ifndef EVENT_CLOCK_H
#define EVENT_CLOCK_H

#ifdef CLOCK_COMPARE
bool clock_candidate(const Snes *snes);
#endif

#include "quiet_clock.h"

static inline void clock_advance(Snes *snes, int cycles) {
    // As in the original loop, a positive odd request ends on an even tick.
    while (cycles > 0) {
        int available = snes->clockEvent - snes->hPos;
        if (available > 0) {
            unsigned span = cycles <= available ? ((unsigned)cycles + 1) & ~1u : (unsigned)available;
            clock_span(snes, span);
            cycles -= (int)span;
        } else {
            snes_runCycle(snes);
            snes->clockEvent = clock_horizon(snes);
            cycles -= 2;
        }
    }
}

#endif
