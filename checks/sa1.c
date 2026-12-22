#include "sa1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

static Snes *board(void) {
    unsigned length = 0x400000;
    uint8_t *rom = calloc(1, length);
    // Mark both ends of each 32 KiB half-bank.
    for (unsigned i = 0; i < 128; ++i) {
        rom[i * 32768] = i;
        rom[i * 32768 + 32767] = i + 128;
    }
    uint8_t *h = rom + 0x7fc0;
    h[0x15] = 0x23;
    h[0x16] = 0x35;
    h[0x17] = 12;
    h[0x18] = 8;
    h[0x1c] = h[0x1d] = 0xff;
    h[0x3d] = 0x80;
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, length) && s->cart->type == 7);
    free(rom);
    return s;
}

static void banks(Snes *s) {
    const unsigned half[] = {0, 0x20, 0x80, 0xa0};
    for (unsigned slot = 0; slot < 4; ++slot) {
        for (unsigned page = 0; page < 8; ++page) {
            for (unsigned both = 0; both <= 1; ++both) {
                snes_cpuWrite(s, 0xbf2220 + slot, (both << 7) | 0x78 | page);
                for (unsigned i = 0; i < 32; ++i) {
                    unsigned lo = ((half[slot] + i) << 16) | 0x8000;
                    unsigned hi = 0xc00000 + (slot * 32 + i) * 32768;
                    unsigned x = (both ? page % 4 : slot) * 32 + i;
                    unsigned y = (page % 4) * 32 + i;
                    assert(snes_cpuRead(s, lo) == x && snes_cpuRead(s, lo + 32767) == x + 128);
                    assert(snes_cpuRead(s, hi) == y && snes_cpuRead(s, hi + 32767) == y + 128);
                }
            }
        }
    }
    snes_cpuWrite(s, 0xc00000, 0xaa);
    assert(snes_cpuRead(s, 0x008000) == 96);
    snes_reset(s, true);
    assert(snes_cpuRead(s, 0xc00000) == 0 && snes_cpuRead(s, 0x008000) == 0);
    puts("PASS all Super MMC slots, both ROM windows, page mirrors and reset");
}

static void memory(Snes *s) {
    for (unsigned i = 0; i < 8; ++i) {
        snes_cpuWrite(s, 0x802229, 1 << i);
        for (unsigned j = 0; j < 8; ++j) {
            unsigned address = 0x3000 + 256 * j;
            snes_cpuWrite(s, address, i + 1);
            snes_cpuWrite(s, 0x3f00ff + address, 8 - i);
            assert(snes_cpuRead(s, address | 0xbf0000) == (j <= i ? j + 1 : 0));
            assert(snes_cpuRead(s, address + 255) == (j <= i ? 8 - j : 0));
        }
    }
    snes_cpuWrite(s, 0x7e3000, 0x77);
    assert(snes_cpuRead(s, 0x3000) == 1 && snes_cpuRead(s, 0x7e3000) == 0x77);
    unsigned gaps[] = {0x2200, 0x2224, 0x2301, 0x2fff, 0xbf3800, 0x500000, 0x600000};
    for (unsigned i = 0; i < sizeof gaps / sizeof *gaps; ++i) {
        s->openBus = 0x5a;
        assert(snes_cpuRead(s, gaps[i]) == 0x5a);
    }
    assert(snes_cpuRead(s, 0x802300) == 0);
    snes_cpuWrite(s, 0x400000, 1);
    snes_cpuWrite(s, 0x43ffff, 1);
    assert(!snes_cpuRead(s, 0x6000) && !snes_cpuRead(s, 0x43ffff));
    for (unsigned n = 0; n < 10; ++n) {
        unsigned edge = 0x400000 + (256u << n);
        snes_cpuWrite(s, 0x2228, n);
        snes_cpuWrite(s, edge - 1, 0x11);
        snes_cpuWrite(s, edge, 0x22);
        assert(!snes_cpuRead(s, edge - 1) && snes_cpuRead(s, edge) == 0x22);
    }
    snes_cpuWrite(s, 0x2226, 0x80);
    for (unsigned i = 0; i < 32; ++i) {
        snes_cpuWrite(s, 0x3f2224, i | 0xe0);
        snes_cpuWrite(s, 0xbf6000, i + 1);
        snes_cpuWrite(s, 0x4c1fff + 8192 * i, i + 32);
        assert(snes_cpuRead(s, 0x7fff) == i + 32);
    }
    for (unsigned i = 0; i < 32; ++i)
        assert(snes_cpuRead(s, 0x400000 + i * 8192) == i + 1);
    snes_reset(s, true);
    assert(!snes_cpuRead(s, 0x3000) && snes_cpuRead(s, 0x6000) == 1);
    const Sa1 *d = s->cart->deviceState;
    assert(d->ccnt == 0x20 && !d->released && !d->sie && !d->siwp);
    assert(!d->sbwe && !d->bmaps && d->bwpa == 15);
    snes_cpuWrite(s, 0x2228, 0);
    snes_cpuWrite(s, 0x4c0000, 0x99); // high mirror of protected byte 0
    assert(snes_cpuRead(s, 0x400000) == 1);
    assert(!s->cart->irq && s->cartEvent == UINT64_MAX);
    puts("PASS I-RAM pages, BW-RAM windows, protection, WRAM priority and open bus");
}

// Observe the first falling CCNT reset edge in this native instance only.
static const CartDevice *original;
static unsigned frame, iram, polls;
static void trace_write(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    const Sa1 *d = c->deviceState;
    bool before = d->released;
    if (!before && !(bank & 0x40) && a >= 0x3000 && a < 0x3800) ++iram;
    original->write(c, bank, a, v);
    if (!before && d->released)
        printf("Frame %u, clock %llu, $%02X:%04X = $%02X, entry $00:%04X, "
               "%u prior I-RAM writes, %u prior flag reads\n", frame,
               (unsigned long long)c->snes->cycles, bank, a, v, d->entry, iram, polls);
}

static uint8_t trace_read(Cart *c, uint8_t bank, uint16_t a) {
    const Sa1 *d = c->deviceState;
    if (!d->released && !(bank & 0x40) && a == 0x2300) ++polls;
    return original->read(c, bank, a);
}

static void trace(const char *path) {
    FILE *f = fopen(path, "rb");
    assert(f);
    uint8_t *rom = malloc(0x400200);
    size_t n = fread(rom, 1, 0x400200, f);
    assert(fgetc(f) == EOF && !ferror(f));
    fclose(f);
    unsigned prefix = n % 32768;
    Snes *s = snes_init();
    assert((!prefix || prefix == 512) && snes_loadRom(s, rom + prefix, n - prefix));
    free(rom);
    assert(s->cart->type == 7);
    original = s->cart->device;
    CartDevice traced = *original;
    traced.write = trace_write;
    traced.read = trace_read;
    s->cart->device = &traced;
    const Sa1 *d = s->cart->deviceState;
    for (frame = 1; frame <= 600 && !d->released; ++frame) snes_runFrame(s);
    assert(d->released);
    snes_free(s);
}

int main(int argc, char **argv) {
    Snes *s = board();
    banks(s);
    memory(s);
#ifdef SA1_TIMING
    extern void check_sa1_timing(Snes *);
    check_sa1_timing(s);
#elif defined(SA1_CPU)
    extern void check_sa1_cpu(Snes *);
    snes_reset(s, true);
    check_sa1_cpu(s);
#endif
    snes_free(s);
    if (argc > 1) trace(argv[1]);
}
