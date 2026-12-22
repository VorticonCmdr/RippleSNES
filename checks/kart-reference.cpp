// Private test frontend only. Observe the pinned Snes9x core through its
// installed DSP callbacks. No changes to the checkout or command results.
#include "snes9x.h"
#include "memmap.h"
#include "kart-trace.h"

static KartTrace trace;
static decltype(GetDSP) originalRead;
static decltype(SetDSP) originalWrite;

static uint8 observeRead(uint16 address) {
    if (address < DSP0.boundary) {
        if (DSP1.command == 10 && DSP1.out_count == 1) ++trace.rows;
        uint8 value = originalRead(address);
        transfer(&trace, false, value);
        return value;
    }
    ++trace.polls;
    return originalRead(address);
}

static void observeWrite(uint8 byte, uint16 address) {
    if (address < DSP0.boundary) {
        if (DSP1.command == 10 && DSP1.out_count) {
            if (DSP1.out_count == 1) ++trace.stops;
        } else if (DSP1.waiting4command && byte < 64) {
            opcode(&trace, byte);
        }
        transfer(&trace, true, byte);
    }
    originalWrite(byte, address);
}

extern "C" bool observe_dsp(void) {
    if (GetDSP != DSP1GetByte || SetDSP != DSP1SetByte || DSP0.boundary != 0x7000) return false;
    originalRead = GetDSP;
    originalWrite = SetDSP;
    GetDSP = observeRead;
    SetDSP = observeWrite;
    return true;
}

extern "C" void collect_dsp(KartTrace *out) {
    *out = trace;
    trace = {};
}
