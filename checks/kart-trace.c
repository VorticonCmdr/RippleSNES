// Linker wrappers confined to the G40 test build.
#include "dsp1.h"
#include "kart-trace.h"

uint8_t __real_dsp1_transfer(Cart *, bool, uint8_t);
uint8_t __real_dsp1_status(const Dsp1 *);
void __real_cart_schedule(Cart *, uint64_t);

static KartTrace trace;
static bool immediate;

KartTrace *dsp1_trace(void) { return &trace; }
void dsp1_immediate(void) { immediate = true; }

uint8_t __wrap_dsp1_status(const Dsp1 *d) {
    ++trace.polls;
    return __real_dsp1_status(d);
}

// Timing control only. Resolve on the next host tick, before the next
// bus access, without changing the order of the DSP state transitions.
void __wrap_cart_schedule(Cart *c, uint64_t deadline) {
    if (immediate && c->type == 6 && deadline != UINT64_MAX) deadline = c->snes->cycles + 1;
    __real_cart_schedule(c, deadline);
}

uint8_t __wrap_dsp1_transfer(Cart *c, bool write, uint8_t byte) {
    const Dsp1 *d = c->deviceState;
    if (write && d->stage == DSP1_IDLE && byte < 64) opcode(&trace, byte);
    if (!(__real_dsp1_status(d) & 0x80)) ++trace.early;
    bool last = d->stage == DSP1_OUTPUT && d->command == 10 && d->index == 3 && d->high;
    uint8_t result = __real_dsp1_transfer(c, write, byte);
    if (last && d->stage == DSP1_FINISH) ++trace.stops;
    if (last && !write) ++trace.rows;
    transfer(&trace, write, write ? byte : result);
    return result;
}
