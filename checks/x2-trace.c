#include "cx4.h"
#include "x2-trace.h"

static X2Trace trace;
static bool full;
X2Trace *x2_trace(void) { return &trace; }
void x2_full_brightness(void) { full = true; }

void x2_port(Cart *c, unsigned port, unsigned v, bool write) {
    const Cx4 *d = c->deviceState;
    const Cpu *r = c->snes->cpu;
    if (write) x2_write(&trace, port, v, d->io[13] | d->io[14] << 8, (r->k << 16) | r->pc);
    else if (port == 0x7f5e) ++trace.polls;
}

void __real_ppu_write(Ppu *, uint8_t, uint8_t);
void __wrap_ppu_write(Ppu *p, uint8_t a, uint8_t v) {
    Snes *s = p->snes;
    if (!a) x2_display(&trace, v, (s->cpu->k << 16) | s->cpu->pc, s->vPos, s->hPos);
    if (full && !a) v |= 15;
    __real_ppu_write(p, a, v);
}

void __real_snes_runFrame(Snes *);
void __wrap_snes_runFrame(Snes *s) {
    trace = (X2Trace){0};
    __real_snes_runFrame(s);
    if (s->cart->type != 8) return;
    Cx4 *d = s->cart->deviceState;
    x2_finish(&trace, (s->cpu->k << 16) | s->cpu->pc, d->ram);
    trace.locked = d->control.locked;
}
