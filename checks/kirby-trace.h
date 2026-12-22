// G50 diagnostics only. Keep counters, control flow and a fingerprint
// of the ordered requests. Never write shared RAM to the report.
#ifndef KIRBY_TRACE_H
#define KIRBY_TRACE_H
#include <stdint.h>
typedef struct {
    uint32_t requests, clears, ready, busy, resetWrites, arithmetic, dma, commands;
    uint32_t display, displayPC, line, dotClock, hostPC, privatePC, requestPC, requestLine;
} KirbyTrace;

static inline void kirby_display(KirbyTrace *t, unsigned v, unsigned pc, unsigned line, unsigned h) {
    t->display = 256 + v; // zero means no write in this frame
    t->displayPC = pc;
    t->line = line;
    t->dotClock = h;
}

static inline void kirby_host(KirbyTrace *t, unsigned a, unsigned v,
                              const uint8_t *iram, unsigned pc, unsigned line) {
    if ((a & 0x40ffff) != 0x300b || !(v & 128)) return;
    if (!t->requests) {
        t->requestPC = pc;
        t->requestLine = line;
    }
    ++t->requests;
    uint32_t target = iram[8] | (iram[9] << 8) | (iram[10] << 16);
    t->commands = (t->commands * 16777619u) ^ target;
}

static inline void kirby_private(KirbyTrace *t, unsigned a, unsigned v) {
    if ((a & 0x40ffff) == 0x300b || (a & 0x40ffff) == 11) {
        if (!(v & 128)) ++t->clears;
    }
}

static inline void kirby_reg(KirbyTrace *t, unsigned a, unsigned v) {
    if (a == 0x2200) ++t->resetWrites;
    if (a == 0x2209) {
        if (v & 1) ++t->ready;
        else ++t->busy;
    }
    if (a == 0x2254) ++t->arithmetic;
    if (a == 0x2230) ++t->dma;
}
#endif
