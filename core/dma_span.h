// Included in snes.c, with access to the same clock_span as the event clock.
#include "quiet_clock.h"

// Return the number of transfers completed. Never cross an event, refresh,
// line end, source page or pending HDMA. All other cases take the byte path.
unsigned snes_dmaSpan(Snes *s, DmaChannel *c, unsigned phase) {
#ifdef SDD1_STREAM
    // Fixed high-ROM reads must visit the channel decoder for every byte.
    if (s->cart->type == 9 && c->fixed && c->aBank >= 0xc0) return 0;
#endif
#ifdef SA1_DMA
    // Even host transfers from WRAM reserve slots on the SA-1 board.
    if (s->cart->type == 7) return 0;
#endif
    if (c->fromB || c->mode > 1 || c->bAdr >= 0x3f ||
        s->dma->hdmaInitRequested || s->dma->hdmaRunRequested) return 0;
    // The IRQ comparator must already have the value for a quiet tick.
    bool vertical = s->vIrqEnabled && s->vTimer == s->vPos;
    if (s->irqCondition != (vertical && !s->hIrqEnabled)) return 0;
#ifdef CART_DEVICES
    // An invalidated horizon forces the byte path. G34 handles internal
    // GSU deadlines inside clock_span, before each byte is read.
    unsigned h = s->hPos, end = s->clockEvent;
    if (end <= h) return 0;
#else
    unsigned h = s->hPos, end = clock_horizon(s);
#endif
    if (h < 536 && end >= 536) end = 534; // refresh on reaching 536
    unsigned n = (end - h) / 8;
    if (c->size && n > c->size) n = c->size;
    BusPage *page = &s->cart->pages[((unsigned)c->aBank << 3) | (c->aAdr >> 13)];
    if (!page->read) return 0;
    int step = c->fixed ? 0 : c->decrement ? -1 : 1;
    unsigned offset = c->aAdr & 0x1fff;
    unsigned room = step < 0 ? offset + 1 : 8192 - offset;
    if (step && n > room) n = room;
    if (n < 4) return 0;

    // Preserve each read, open-bus update, PPU write and its exact timestamp.
    for (unsigned i = 0; i < n; ++i) {
        clock_span(s, 8);
        s->openBus = page->read[c->aAdr & page->mask];
        snes_writeBBus(s, c->bAdr + ((phase + i) & c->mode), s->openBus);
        c->aAdr += step;
        c->size--;
    }
    return n;
}
