#ifndef X2_TRACE_H
#define X2_TRACE_H
#include <stdint.h>

// Test-only per-frame counts and fingerprints. No game data is exported.
typedef struct {
    uint32_t runs, dma, loads, polls, sprites, command, requests, requestPC;
    uint32_t display, displayPC, line, dotClock, hostPC, ram, oam, locked;
} X2Trace;

static inline void x2_display(X2Trace *t, unsigned v, unsigned pc, unsigned line, unsigned dot) {
    t->display = 256 + v;
    t->displayPC = pc;
    t->line = line;
    t->dotClock = dot;
}

static inline void x2_write(X2Trace *t, unsigned address, unsigned v, unsigned page, unsigned pc) {
    if (address == 0x7f47) ++t->dma;
    if (address == 0x7f48) ++t->loads;
    if (address != 0x7f4f) return;
    if (!t->runs++) t->requestPC = pc;
    if (!v && !page) ++t->sprites;
    t->command = (page << 8) | v;
    t->requests = t->requests * 16777619u ^ t->command;
}

static inline void x2_finish(X2Trace *t, unsigned pc, const uint8_t *ram) {
    t->hostPC = pc;
    for (unsigned i = 0; i < 3072; ++i) {
        t->ram = t->ram * 16777619u ^ ram[i];
        if (i == 543) t->oam = t->ram;
    }
}
#endif
