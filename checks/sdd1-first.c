// Probe only. Observe the first armed channel at the host launch edge.
#include "sdd1.h"
static uint32_t event[12];
uint32_t *sdd1_first(void) { return event; }

void __real_dma_startDma(Dma *, uint8_t, bool);
void __wrap_dma_startDma(Dma *dma, uint8_t mask, bool hdma) {
    Snes *s = dma->snes;
    Cart *c = s->cart;
    if (!hdma && c->type == 9) {
        Sdd1 *d = c->deviceState;
        unsigned active = mask & d->enable & d->armed;
        if (active && !event[0]) {
            unsigned i = __builtin_ctz(active);
            DmaChannel *q = dma->channel + i;
            unsigned src = (q->aBank << 16) | q->aAdr;
            event[0] = s->cycles;
            event[1] = i;
            event[2] = src;
            event[3] = sdd1_offset(c, src);
            event[4] = 0x2100 + q->bAdr;
            event[5] = q->size ? q->size : 65536;
            event[6] = q->mode | q->fixed << 3 | q->decrement << 4 | q->fromB << 7;
            event[7] = mask | d->enable << 8 | d->armed << 16;
            for (unsigned j = 0; j < 4; ++j) event[j+8] = d->bank[j];
        }
    }
    __real_dma_startDma(dma, mask, hdma);
}
