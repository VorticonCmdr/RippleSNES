// LakeSnes accounts for DRAM refresh once per bus access before clock_advance.
// The original snes_runCycle handles every event tick.
#ifndef EVENT_CLOCK_H
#define EVENT_CLOCK_H

#ifdef CLOCK_COMPARE
bool clock_candidate(const Snes *snes);
#endif

// Called after an original tick. Horizon is the first H position that must
// run another original tick. A zero horizon also invalidates the cache.
static inline unsigned clock_horizon(const Snes *snes) {
    unsigned h = snes->hPos;
    // Leave all line endings to LakeSnes (short NTSC, ordinary and long PAL).
    // The tick at H=0 handles frame/blank transitions and vertical IRQs.
    if (!h || h >= 1358) return h;
    unsigned next = h <= 16 ? 16 : h <= 512 ? 512 : h <= 1104 ? 1104 : 1358;
    if (snes->hIrqEnabled) {
        // Sample both the match and its falling edge, even if the interrupt
        // was acknowledged before the following tick.
        if (snes->irqCondition) return h;
        unsigned match = snes->hTimer * 4u;
        if (match >= h && match < next) next = match;
    }
    return next;
}

static inline void clock_span(Snes *snes, unsigned cycles) {
    // Match the exact order of floating point additions in snes_runCycle.
    // Multiplying by the span instead can change the integer APU catch-up.
    double step = (snes->palTiming ? apuCyclesPerMasterPal : apuCyclesPerMaster) * 2.0;
    double apu = snes->apuCatchupCycles;
    if (cycles == 8) apu += step;
    if (cycles == 6 || cycles == 8) {
        apu += step;
        apu += step;
        apu += step;
    } else {
        for (unsigned i = 0; i < cycles; i += 2) apu += step;
    }
    snes->apuCatchupCycles = apu;
    snes->cycles += cycles;
    snes->hPos += cycles;
    // The timer is observed on register reads and only starts on a tick
    // entering VBlank. It may expire inside an otherwise quiet span.
    if (snes->autoJoyTimer)
        snes->autoJoyTimer = snes->autoJoyTimer > cycles ? snes->autoJoyTimer - cycles : 0;
}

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
