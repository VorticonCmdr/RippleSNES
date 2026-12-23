// G63. Observe writes before the SNES updates its own live counters.
#include "sdd1.h"

#ifdef SDD1_MONITOR
void sdd1_monitor(Cart *, unsigned, unsigned);
#endif

void sdd1_observe(Cart *c, uint16_t port, uint8_t v) {
    Sdd1 *d = c->deviceState;
    Sdd1Channel *q = &d->channel[(port >> 4) & 7];
    unsigned reg = port & 15;
    if (reg >= 2 && reg <= 4) {
        unsigned shift = 8 * (reg-2);
        q->address = (q->address & ~(255u << shift)) | ((unsigned)v << shift);
    }
    if (reg == 5) q->count = (q->count & 0xff00) | v;
    if (reg == 6) q->count = (q->count & 255) | (v << 8);
}

void sdd1_launch(Cart *c, uint8_t mask) {
    Sdd1 *d = c->deviceState;
#ifdef SDD1_STREAM
    if (d->owner) sdd1_stop(c, d->owner-1);
#endif
    d->selected = 0;
    mask &= d->enable & d->armed;
    for (unsigned i=0; i<8; ++i) {
        if (!(mask & (1u << i))) continue;
        const DmaChannel *q = &c->snes->dma->channel[i];
        const Sdd1Channel *latch = &d->channel[i];
        if (q->fromB || !q->fixed || q->aBank < 0xc0 || q->size != latch->count ||
            latch->address != (unsigned)((q->aBank << 16) | q->aAdr)) continue;
        d->selected |= 1u << i;
    }
#ifdef SDD1_MONITOR
    sdd1_monitor(c, 8, d->selected);
#endif
}

void sdd1_stop(Cart *c, unsigned i) {
    Sdd1 *d = c->deviceState;
    d->selected &= ~(1u << i);
#ifdef SDD1_STREAM
    if (d->owner == i+1) {
        d->owner = 0;
        d->stream = (Sdd1Stream){0};
    }
#endif
}

#ifdef SDD1_STREAM
// The compressed cursor walks the four logical windows independently
// of the fixed A-bus address. Fetches cost no additional SNES cycles.
static int fetch(void *source, uint32_t address) {
    Cart *c = source;
    unsigned offset = sdd1_offset(c, address);
    return offset < c->romSize ? c->rom[offset] : c->snes->openBus;
}
#endif

bool sdd1_dma_read(Cart *c, unsigned i, const DmaChannel *q, uint8_t *value) {
    Sdd1 *d = c->deviceState;
    unsigned mask = 1u << i;
    if (!(d->selected & d->armed & d->enable & mask)) return false;
    Sdd1Channel *latch = &d->channel[i];
    if (latch->address != (unsigned)((q->aBank << 16) | q->aAdr)) return false;
#ifdef SDD1_MONITOR
    sdd1_monitor(c, i, latch->address);
#endif
#ifdef SDD1_STREAM
    if (d->owner != i+1) {
        sdd1_begin(&d->stream, fetch, c, latch->address);
        d->owner = i+1;
    }
    *value = sdd1_next(&d->stream, fetch, c);
#endif
    // A programmed zero wraps and completes on the 65,536th byte.
    if (!--latch->count) {
        d->armed &= ~mask;
        sdd1_stop(c, i);
    }
#ifdef SDD1_STREAM
    return true;
#else
    (void)value;
    return false; // G63 counts eligible reads while still delivering raw ROM.
#endif
}
