// G66. Decode a detached record before touching the live console.
#include "sdd1.h"
#include <string.h>

bool sdd1_valid_state(uint8_t *state, unsigned length) {
    enum { DEVICE = 122, CYCLES = 29 + 10 + 3 + 12 * 2 + 2 * 4 };
    if (length < CYCLES + 8 + 9 + DEVICE) return false;
    uint64_t now, event;
    uint8_t *record = state + length - DEVICE;
    memcpy(&now, state + CYCLES, 8);
    memcpy(&event, record - 9, 8);
    if ((now & 1) || now > UINT64_MAX - 0x200000 || event != UINT64_MAX || record[-1])
        return false;
    Sdd1 d = {0};
    StateHandler read = { .data = record, .allocSize = DEVICE };
    sdd1_fields(&d, &read);
    if (read.offset != DEVICE || d.owner > 8 || (d.selected & ~(d.enable & d.armed))) return false;
    for (unsigned i=0; i<4; ++i) if (d.bank[i] & 0x70) return false;
    for (unsigned i=0; i<8; ++i) {
        unsigned a = d.channel[i].address;
        if (a > 0xffffff || ((d.selected >> i & 1) && a < 0xc00000)) return false;
    }
    if (!d.owner) {
        for (unsigned i=56; i<DEVICE; ++i) if (record[i]) return false;
        return true;
    }
    unsigned i = d.owner-1;
    const Sdd1Stream *s = &d.stream;
    if (!(d.selected >> i & 1) || !d.channel[i].count ||
        s->next <= d.channel[i].address || s->next - d.channel[i].address > 65536*8+1 ||
        s->bits > 7 || s->header > 15 || (s->header >= 12 && s->partner)) return false;
    for (unsigned k=0; k<8; ++k)
        if (s->run[k] >= (1u << k) || (!s->run[k] && (s->tail >> k & 1))) return false;
    for (unsigned k=0; k<32; ++k)
        if (s->context[k] > 96 || (s->context[k] & 63) > 32) return false;
    return true;
}
