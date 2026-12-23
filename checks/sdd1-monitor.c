#include "sdd1.h"

static uint32_t trace[20];
uint32_t *sdd1_trace(void) { return trace; }
void sdd1_monitor(Cart *c, unsigned i, unsigned v) {
    if (i == 8) {
        trace[16] |= v;
        if (v) ++trace[17];
    } else {
        ++trace[i];
        trace[i+8] = v;
        if (!trace[18]) trace[18] = c->snes->cycles;
        trace[19] = c->snes->cycles;
    }
}
