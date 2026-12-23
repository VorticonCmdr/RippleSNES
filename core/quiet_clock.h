#ifndef QUIET_CLOCK_H
#define QUIET_CLOCK_H
#ifdef GSU_BATCH
#include "gsu.h"
#endif

// Called after an original tick. Horizon is the first H position that must
// run another original tick. A zero horizon also invalidates the cache.
static inline unsigned clock_horizon(const Snes *snes) {
    unsigned h = snes->hPos;
    // Leave all line endings to LakeSnes (short NTSC, ordinary and long PAL).
    // The tick at H=0 handles frame/blank transitions and vertical IRQs.
    if (!h || h >= 1358) return h;
    unsigned next = h <= 16 ? 16 : h <= 512 ? 512 : h <= 1104 ? 1104 : 1358;
#if OBC1 >= 94
    const Scope *gun=&snes->input2->scope;
    if (gun->low) return h;
    if (gun->armed) {
        unsigned hit=beam_h(snes,gun);
        if (hit>=h && hit<next) next=hit;
    }
#endif
    if (snes->hIrqEnabled) {
        // Sample both the match and its falling edge, even if the interrupt
        // was acknowledged before the following tick.
        if (snes->irqCondition) return h;
        unsigned match = snes->hTimer * 4u;
        if (match >= h && match < next) next = match;
    }
#if defined(CART_DEVICES) && !defined(GSU_BATCH)
    // snes_runCycle advances two clocks before checking the cartridge.
    // Leave the tick reaching the deadline to that handler.
    if (snes->cartEvent <= snes->cycles + (next - h)) {
        uint64_t delta = snes->cartEvent - snes->cycles;
        if (snes->cartEvent <= snes->cycles) return h;
        next = h + ((unsigned)(delta - 1) & ~1u);
    }
#endif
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
#ifdef GSU_BATCH
    // Within a quiet span no host bus access or interrupt poll can
    // observe the GSU. Retire its events in order before returning.
    if (snes->cartEvent <= snes->cycles) {
        snes->cartEvent = UINT64_MAX;
#ifdef GSU_DIRECT_SYNC
        // Preserve the G34 direct call when the installed synchronizer
        // is the GSU. Every other device keeps its own callback.
        if (snes->cart->device->sync == gsu_sync)
            gsu_sync(snes->cart, snes->cycles);
        else
            cart_sync(snes->cart);
#elif defined(DSP1_BOARD) || defined(SA1_TIMING) || defined(CX4_TIMING)
        // Mixed-device builds must dispatch through the installed board.
        cart_sync(snes->cart);
#else
        gsu_sync(snes->cart, snes->cycles);
#endif
    }
#endif
    // The timer is observed on register reads and only starts on a tick
    // entering VBlank. It may expire inside an otherwise quiet span.
    if (snes->autoJoyTimer)
        snes->autoJoyTimer = snes->autoJoyTimer > cycles ? snes->autoJoyTimer - cycles : 0;
}

#endif
