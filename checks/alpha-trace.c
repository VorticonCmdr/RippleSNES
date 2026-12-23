#include "sdd1.h"
#include "alpha-trace.h"

static AlphaTrace trace;
static bool full;
AlphaTrace *alpha_trace(void) { return &trace; }
void alpha_full_brightness(void) { full = true; }

bool __real_sdd1_dma_read(Cart *, unsigned, const DmaChannel *, uint8_t *);
bool __wrap_sdd1_dma_read(Cart *c, unsigned i, const DmaChannel *q, uint8_t *v) {
    const Sdd1 *d = c->deviceState;
    bool start = !d->owner;
    if (!__real_sdd1_dma_read(c, i, q, v)) return false;
    if (start) alpha_start(&trace, i, (q->aBank << 16) | q->aAdr, q->size, q->bAdr, q->mode);
    alpha_byte(&trace, *v);
    return true;
}

void __real_ppu_write(Ppu *, uint8_t, uint8_t);
void __wrap_ppu_write(Ppu *p, uint8_t a, uint8_t v) {
    Snes *s = p->snes;
    if (!a) alpha_display(&trace, v, (s->cpu->k << 16) | s->cpu->pc, s->vPos, s->hPos);
    if (full && !a) v |= 15;
    __real_ppu_write(p, a, v);
}

void __real_snes_runFrame(Snes *);
void __wrap_snes_runFrame(Snes *s) {
    trace.size = trace.requests = trace.bytes = trace.overflow = 0;
    trace.display = trace.pc = trace.line = trace.dot = 0;
    __real_snes_runFrame(s);
}
