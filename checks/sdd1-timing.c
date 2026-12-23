#include "sdd1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static Snes *board(void) {
    uint8_t *rom = calloc(1, 0x400000);
    uint8_t *h = rom + 0x7fc0;
    h[21] = 0x32;
    h[22] = 0x43;
    h[23] = 12;
    h[28] = h[29] = 255;
    h[61] = 128;
    unsigned x = 1654639;
    for (int i=0; i<40000; ++i) {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        rom[0x80000+i] = x;
    }
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, 0x400000) && s->cart->type == 9);
    free(rom);
    return s;
}

static void setup(Snes *s, bool armed) {
    snes_write(s, 0x2115, 128);
    snes_write(s, 0x2116, 0);
    snes_write(s, 0x2117, 0);
    const uint8_t regs[] = {9, 0x18, 0, 0, 0xc8, 0, 16};
    for (unsigned i=0; i<sizeof regs; ++i) snes_write(s, 0x4300+i, regs[i]);
    snes_write(s, 0x4800, 1);
    snes_write(s, 0x4801, armed);
}

static uint64_t transfer(Snes *s, bool armed, unsigned hdma) {
    snes_reset(s, true);
    snes_runCycles(s, 256);
    snes_cpuIdle(s, false); // retire the line-zero HDMA request before enabling
    setup(s, armed);
    snes_write(s, 0x4207, 160);
    snes_write(s, 0x4208, 0);
    snes_write(s, 0x4200, 0x10);
    if (hdma) {
        snes_write(s, 0x420c, hdma);
        DmaChannel *q = &s->dma->channel[hdma == 2];
        q->repCount = 1;
        q->doTransfer = true;
        if (hdma == 2) {
            snes_write(s, 0x4310, 0);
            snes_write(s, 0x4311, 0x80);
            q->aBank = 0xc8;
            q->tableAdr = 0;
            snes_write(s, 0x2181, 0);
            snes_write(s, 0x2182, 0);
            snes_write(s, 0x2183, 0);
        }
    }
    snes_write(s, 0x420b, 1);
    snes_cpuIdle(s, false);
    snes_cpuIdle(s, false);
    Sdd1 *d = s->cart->deviceState;
    assert(!d->owner && !d->selected && s->inIrq);
    unsigned left = s->dma->channel[0].size;
    if (hdma == 1) {
        assert(left && left < 4096 && d->armed && d->channel[0].count == left);
    } else {
        assert(!left && !d->armed && s->vPos >= 24);
        if (hdma) assert(s->ram[0] == 0x35);
        if (armed) {
            // First eight words from the independent G62 reference.
            const uint16_t words[] = {0xe700,0xcd30,0x4e28,0x1900,0x9c04,0x6904,0xb743,0x2c83};
            assert(!memcmp(s->ppu->vram, words, sizeof words));
        } else assert(s->ppu->vram[0] == 0x3535);
    }
    return s->cycles;
}

// Pause between individual DMA reads, including an unconsumed planar
// partner. Normal player saves are made at frame boundaries.
static void resume(Snes *s, unsigned split) {
    snes_reset(s, true);
    setup(s, true);
    snes_write(s, 0x420b, 1);
    DmaChannel *q = &s->dma->channel[0];
    uint8_t expected[4096], v;
    for (unsigned i=0; i<split; ++i) {
        assert(sdd1_dma_read(s->cart, 0, q, &v));
        --q->size;
    }
    unsigned n = snes_saveState(s, NULL);
    uint8_t *save = malloc(n);
    assert(snes_saveState(s, save) == n && sdd1_valid_state(save, n));
    for (unsigned i=split; i<4096; ++i) {
        assert(sdd1_dma_read(s->cart, 0, q, &expected[i]));
        --q->size;
    }
    snes_reset(s, true);
    assert(!((Sdd1 *)s->cart->deviceState)->owner);
    assert(snes_loadState(s, save, n));
    assert(q->size == 4096-split);
    for (unsigned i=split; i<4096; ++i) {
        assert(sdd1_dma_read(s->cart, 0, q, &v) && v == expected[i]);
        --q->size;
    }
    assert(!((Sdd1 *)s->cart->deviceState)->armed);
    uint8_t *d = save + n - 122;
    const unsigned offsets[] = {54,55,59,76,85,117,119};
    const uint8_t invalid[] = {0,9,255,1,33,16,8};
    for (unsigned i=0; i<sizeof invalid; ++i) {
        v = d[offsets[i]];
        d[offsets[i]] = invalid[i];
        assert(!sdd1_valid_state(save, n));
        d[offsets[i]] = v;
    }
    free(save);
}

int main(void) {
    Snes *s = board();
    uint16_t vram[2048];
    uint64_t cycles[3];
    for (unsigned mode=0; mode<2; ++mode) {
        fast = mode;
        for (unsigned hdma=0; hdma<3; ++hdma) {
            uint64_t end = transfer(s, true, hdma);
            if (!mode) cycles[hdma] = end;
            assert(cycles[hdma] == end);
            if (hdma == 1) continue;
            if (!mode && !hdma) memcpy(vram,s->ppu->vram,sizeof vram);
            assert(!memcmp(vram,s->ppu->vram,sizeof vram));
            assert(end == transfer(s, false, hdma));
        }
    }
    assert(cycles[2] > cycles[0]);
    printf("PASS master clocks %llu, cancelled %llu, HDMA %llu\n", cycles[0],cycles[1],cycles[2]);
    resume(s,1);
    resume(s,510);
    resume(s,4095);
    puts("PASS partial streams and malformed decoder records");
    snes_free(s);
}
