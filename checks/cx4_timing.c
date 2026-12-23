#include "cx4.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static Snes *slow;
bool clock_candidate(const Snes *s) { return s != slow; }

static uint64_t expected(const Snes *s, uint64_t master) {
    return s->palTiming ? master * 20000000 / 21281370 : master * 220000000 / 236250000;
}

// Advance to the exact master edge of an isolated device test.
static void edge(Snes *s, unsigned chip) {
    s->cycles = s->palTiming ? ((uint64_t)chip * 21281370 + 19999999) / 20000000 :
                              ((uint64_t)chip * 236250000 + 219999999) / 220000000;
    cart_sync(s->cart);
}

static void setup(Snes *s, const uint16_t *code, unsigned count, unsigned wait) {
    snes_reset(s, true);
    for (unsigned i = 0; i < count; ++i) {
        s->cart->rom[0x10000 + i*2] = code[i];
        s->cart->rom[0x10001 + i*2] = code[i] >> 8;
    }
    snes_write(s, 0x7f50, wait << 4);
    snes_write(s, 0x7f51, 1);
    snes_write(s, 0x7f4a, 0x80);
    snes_write(s, 0x7f4b, 2);
    snes_write(s, 0x7f48, 0);
}

static void transfers(Snes *s) {
    Cx4 *d = s->cart->deviceState;
    uint16_t nops[256] = {0};
    nops[255] = 0xfc00;
    setup(s, nops, 256, 0);
    edge(s, 512);
    snes_write(s, 0x7f4f, 0);
    edge(s, 767);
    assert(d->cpu.running && d->cpu.pc == 255);
    edge(s, 768);
    assert(!d->cpu.running && !d->cpu.pc);
    snes_write(s, 0x7f4f, 0);
    assert(!d->rollover && !d->clock.remaining && !d->io[8]);
    const uint16_t code[] = {0x6260,0x612e,0x4000,0x1c00,0xe161,0xfc00};
    for (unsigned ws = 0; ws < 8; ++ws) {
        unsigned fill = (ws+1)*512;
        setup(s, code, 6, ws);
        snes_write(s, 0x7f6a, 0x47);
        snes_write(s, 0x7f81, 0x80);
        snes_write(s, 0x7f82, 2);
        assert(snes_read(s, 0x7f5e) == 0xc0);
        assert(snes_read(s, 0xffea) == 0x47);
        s->openBus = 0xa2;
        assert(snes_read(s, 0x028000) == 0xa2);
        edge(s, fill-1);
        assert(!d->valid && d->clock.remaining == 1 && d->clock.fillWait == 1);
        edge(s, fill);
        assert(d->valid == 1 && !snes_read(s, 0x7f5e));
        snes_write(s, 0x7f4f, 0);
        assert(snes_read(s, 0x7f5e) == 0x40 && snes_read(s, 0x028000) == 0x60);
        edge(s, fill+2);
        assert(d->clock.busAddress == 0x028000 && d->clock.busWait == ws+1);
        assert(snes_read(s, 0x7f53) == 0xc0 && !d->cpu.mdr);
        edge(s, fill+2+ws);
        assert(!d->cpu.mdr);
        edge(s, fill+3+ws);
        assert(d->cpu.mdr == 0x60 && d->cpu.mar == 0x028001 && !d->clock.busWait);
        edge(s, fill+6+(ws > 1 ? ws-1 : 0));
        assert(!d->cpu.running && d->gpr[3] == 0x60 && s->cartEvent == UINT64_MAX);
    }
    // A write to the private bus never re-enters host I/O.
    setup(s, code, 6, 0);
    edge(s, 512);
    d->cpu.mar = 0x806002;
    d->cpu.mdr = 0x58;
    d->io[16] = 3;
    cx4_bus(d, true, true);
    cx4_wake(s->cart);
    edge(s, 515);
    assert(!d->ram[2]);
    edge(s, 516);
    assert(d->ram[2] == 0x58);
    d->cpu.mar = 0x007f4f;
    cx4_bus(d, true, true);
    cx4_wake(s->cart);
    edge(s, 520);
    assert(!d->cpu.running && !d->io[15]);

    // A real SNES DMA channel samples vector substitution during a fill.
    setup(s, code, 6, 7);
    snes_write(s, 0x7f6a, 0x97);
    uint8_t fields[] = {0,0x80,0xea,0xff,0,1,0};
    for (unsigned i = 0; i < sizeof fields; ++i) snes_write(s, 0x4300+i, fields[i]);
    snes_cpuWrite(s, 0x420b, 1);
    snes_cpuIdle(s, false);
    snes_cpuIdle(s, false);
    assert(s->ram[0] == 0x97 && d->clock.remaining);
    snes_reset(s, true);
    assert(!d->clock.remaining && !cx4_status(d));
}

static void compare(Snes *a, Snes *b) {
    const uint16_t loop[] = {0x8401,0x0800};
    setup(a, loop, 2, 4);
    setup(b, loop, 2, 4);
    snes_write(a, 0x7f4f, 0);
    snes_write(b, 0x7f4f, 0);
    Cx4 *x = a->cart->deviceState, *y = b->cart->deviceState;
    for (unsigned i = 0; i < 120000; ++i) {
        int n = 2 + i % 59 * 2;
        snes_runCycles(a, n);
        snes_runCycles(b, n);
        assert(a->cycles == b->cycles && a->cartEvent == b->cartEvent);
        assert(!memcmp(&x->cpu, &y->cpu, sizeof x->cpu));
        assert(x->clock.remaining == y->clock.remaining && x->clock.delay == y->clock.delay);
        uint64_t ticks = expected(a, a->cycles);
        assert(x->cpu.a == (ticks <= 2560 ? 0 : (ticks - 2560 + 3) / 4));
    }
    printf("PASS %s, %llu master clocks, 120000 matching scheduler intervals\n",
           a->palTiming ? "PAL" : "NTSC", (unsigned long long)a->cycles);
}

#ifdef CX4_DMA
static void dma(Snes *s, unsigned from, unsigned to, unsigned n) {
    uint8_t bytes[] = {from, from >> 8, from >> 16, n, n >> 8, to, to >> 8, to >> 16};
    for (unsigned i = 0; i < 8; ++i) snes_write(s, 0x806f40 + i, bytes[i]);
}

static void control(Snes *s) {
    Cx4 *d = s->cart->deviceState;
    Cx4Control *m = &d->control;
    snes_reset(s, true);
    for (unsigned i = 0; i < 3072; ++i) s->cart->rom[0x10400+i] = 1 + i % 251;
    dma(s, 0x028400, 0x6000, 0);
    assert(!cx4_status(d));
    dma(s, 0x828400, 0x3f7000, 3072);
    edge(s, 7);
    assert(d->ram[0] == 1 && !d->ram[1] && m->left == 3071);
    snes_write(s, 0x7f55, 0);
    assert(snes_read(s, 0x7f5e) == 0x41 && s->cartEvent == UINT64_MAX);
    edge(s, 77);
    assert(m->left == 3071 && snes_read(s, 0x028400) == 1);
    snes_write(s, 0x7f5d, 0);
    edge(s, 78);
    assert(d->ram[1] == 2 && m->left == 3070);
    snes_write(s, 0x7f40, 0xff);
    snes_write(s, 0x7f47, 0); // no retrigger during DMA
    edge(s, 70 + 3072*4);
    assert(!m->left && !cx4_status(d) && !s->cart->irq);
    assert(!memcmp(d->ram, s->cart->rom + 0x10400, 3072));
    dma(s, 0x028400, 0x700000, 1);
    edge(s, 70 + 3072*4 + 4);
    assert(m->writing && m->data == 1 && m->left == 1);
    edge(s, 70 + 3072*4 + 8);
    assert(!m->left && snes_read(s, 0x700000) == 0);
    dma(s, 0x700000, 0x6000, 1);
    edge(s, 70 + 3072*4 + 12);
    assert(!d->ram[0] && !m->left);
    dma(s, 0x028400, 0x6bff, 65535);
    edge(s, 70 + 3072*4 + 16);
    assert(m->locked && m->left == 65534 && d->ram[3071] == 1 && s->cartEvent == UINT64_MAX);
    snes_write(s, 0x7f53, 0);
    unsigned routes[][2] = {{0x6000,0x6010}, {0x6000,0x8000}, {0x4200,0x6000},
                             {0x8000,0x7f4f}, {0x700000,0x700010}};
    for (unsigned i = 0; i < sizeof routes / sizeof *routes; ++i) {
        dma(s, routes[i][0], routes[i][1], 1);
        assert(m->locked && s->cartEvent == UINT64_MAX);
        snes_write(s, 0x7f53, 1);
        assert(!m->locked && !cx4_status(d));
    }

    uint16_t code[] = {0xfc00};
    for (unsigned n = 1; n <= 7; ++n) {
        setup(s, code, 1, 0);
        edge(s, 511);
        snes_write(s, 0x7f55 + n, 0);
        edge(s, 510 + n*32);
        assert(m->duration == 1 && d->clock.remaining == 1);
        edge(s, 511 + n*32);
        assert(!m->suspended && d->clock.remaining == 1);
        edge(s, 512 + n*32);
        assert(!d->clock.remaining);
    }
    snes_write(s, 0x7f51, 0);
    snes_write(s, 0x7f55, 0);
    snes_write(s, 0x7f4f, 0);
    edge(s, 800);
    assert(d->cpu.running && !s->cart->irq);
    snes_write(s, 0x7f5d, 0);
    edge(s, 801);
    assert(s->cart->irq && s->cpu->irqWanted && snes_read(s, 0x7f5e) == 2);
    snes_write(s, 0x7f5e, 0);
    assert(!cx4_status(d) && s->cart->irq);
    s->inIrq = true;
    snes_write(s, 0x7f51, 1);
    assert(!s->cart->irq && s->cpu->irqWanted);
    snes_read(s, 0x4211);
    assert(!s->cpu->irqWanted);
    snes_write(s, 0x7f4f, 0);
    edge(s, 802);
    assert(!s->cart->irq && !m->pending);
    snes_write(s, 0x7f51, 0);
    snes_write(s, 0x7f4f, 0);
    edge(s, 803);
    assert(s->cart->irq && m->pending);
    snes_reset(s, true);
    assert(!s->cart->irq && !m->pending && !m->left && s->cartEvent == UINT64_MAX);
    puts("PASS CX4 DMA, suspension, invalid routes, forced stop and independent IRQ sources");
}
#endif

void check_cx4_timing(Snes *a, Snes *b) {
    slow = a;
    for (unsigned pal = 0; pal <= 1; ++pal) {
        a->palTiming = b->palTiming = pal;
        transfers(b);
#ifdef CX4_DMA
        control(b);
#endif
        compare(a, b);
    }
    slow = NULL;
    puts("PASS timed cache, external reads and writes, WAIT, vectors, ROM grants and SNES DMA");
}
