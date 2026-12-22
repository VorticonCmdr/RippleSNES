// G50 probe only. Collect the same write events as the reference adapter.
#include "sa1.h"
#include "kirby-trace.h"

static KirbyTrace trace;
static bool full;

// On a separate replay, recover the unfaded image of the same frame.
void kirby_full_brightness(void) { full = true; }

KirbyTrace *kirby_trace(void) { return &trace; }

void sa1_bus_trace(Cart *c, bool host, unsigned address, uint8_t value) {
    Sa1 *d = c->deviceState;
    if (address & 0x400000) return;
    if (host) {
        Cpu *cpu = c->snes->cpu;
        kirby_host(&trace, address, value, d->iram, (cpu->k << 16) | cpu->pc, c->snes->vPos);
    } else kirby_private(&trace, address, value);
    kirby_reg(&trace, address & 0xffff, value);
}

void __real_ppu_write(Ppu *, uint8_t, uint8_t);
void __wrap_ppu_write(Ppu *p, uint8_t a, uint8_t v) {
    Snes *s = p->snes;
    if (!a) kirby_display(&trace, v, (s->cpu->k << 16) | s->cpu->pc, s->vPos, s->hPos);
    if (full && !a) v |= 15;
    __real_ppu_write(p, a, v);
}

void __real_snes_runFrame(Snes *);
void __wrap_snes_runFrame(Snes *s) {
    __real_snes_runFrame(s);
    if (s->cart->type != 7) return;
    Sa1 *d = s->cart->deviceState;
    trace.hostPC = (s->cpu->k << 16) | s->cpu->pc;
    trace.privatePC = (d->cpu.k << 16) | d->cpu.pc;
}
