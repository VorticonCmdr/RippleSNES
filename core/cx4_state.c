// G59. Check the wire record before the console loader mutates live state.
#include "cx4.h"
#include <string.h>

static uint64_t ticks(const uint8_t *p) {
    uint64_t v;
    memcpy(&v, p, sizeof v); // unaligned little-endian Wasm load
    return v;
}

bool cx4_valid_state(uint8_t *state, unsigned length) {
    enum { CYCLES = 29 + 10 + 3 + 12 * 2 + 2 * 4,
           DEVICE = 17 + 20 + 1034 + 71 + 3171 };
    if (length < CYCLES + 8 + 9 + DEVICE) return false;
    uint64_t now = ticks(state + CYCLES);
    if ((now & 1) || now > UINT64_MAX - 0x200000) return false;
    uint8_t *record = state + length - DEVICE;
    Cx4 d = {0};
    StateHandler read = { .data = record, .allocSize = DEVICE };
    cx4_fields(&d, &read);
    if (read.offset != DEVICE) return false;

    const Cx4Cpu *r = &d.cpu;
    if ((r->a | r->hi | r->lo | r->mdr | r->mar | r->rom | r->ram | r->dpr) > 0xffffff ||
        (r->pb | r->p) > 0x7fff || r->flags > 15 || (r->flags & 12) == 12) return false;
    for (unsigned i = 0; i < 8; ++i) if (r->stack[i] > 0x7fffff) return false;
    if (d.io[8] > 1 || d.io[12] > 3 || d.io[14] > 127 ||
        (d.io[16] & 0x88) || (d.io[17] | d.io[18]) > 1) return false;

    const Cx4Clock *t = &d.clock;
    if ((d.tag[0] | d.tag[1] | t->busAddress) > 0xffffff || d.valid > 3 ||
        t->slot > 1 || t->remaining > 512 || t->fillWait > 8 ||
        !!t->remaining != !!t->fillWait || (t->remaining && (d.valid & (1u << t->slot))) ||
        t->busWait > 8 || (!t->busWait && (t->write || t->wait)) || t->delay > 2) return false;
    const Cx4Control *m = &d.control;
    if (!cx4_dma_valid(m) || (m->left && (r->running || t->remaining || t->busWait)) ||
        m->duration > 224 || (m->duration && !m->suspended)) return false;
    // Acknowledging status can leave the line asserted until the mask changes.
    if (record[-1] > 1 || (d.io[17] && record[-1]) || (m->pending && !record[-1])) return false;
    bool active = cx4_active(&d);
    if (t->last != (active ? now : 0) || ticks(record - 9) != (active ? now + 1 : UINT64_MAX))
        return false;

    uint8_t canonical[DEVICE];
    StateHandler write = { .saving = true, .bounded = true, .data = canonical, .allocSize = DEVICE };
    cx4_fields(&d, &write);
    return !write.failed && write.offset == DEVICE && !memcmp(canonical, record, DEVICE);
}
