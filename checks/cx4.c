#include "cx4.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

static Snes *board(unsigned length) {
    uint8_t *rom = calloc(1, length);
    for (unsigned i = 0; i < length / 32768; ++i) {
        rom[i * 32768] = i;
        rom[i * 32768 + 32767] = i + 128;
    }
    uint8_t *h = rom + 0x7fc0;
    h[-1] = 0x10;
    h[0x15] = 0x20;
    h[0x16] = 0xf3;
    h[0x17] = 11;
    h[0x1a] = 0x33;
    h[0x1c] = h[0x1d] = 0xff;
    h[0x3d] = 0x80;
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, length) && s->cart->type == 8);
    free(rom);
    return s;
}

static void banks(Snes *s, bool split) {
    assert(!s->cart->ramSize && !s->cart->device->battery);
    assert(snes_cpuRead(s, 0x7f52) == 1);
    for (unsigned mode = 0; mode <= 1; ++mode) {
        snes_cpuWrite(s, 0xbf7f52, mode);
        for (unsigned i = 0; i < 64; ++i) {
            unsigned a = (i << 16) | 0x8000;
            unsigned page = i;
            if (split && i >= 32) page = mode ? i - 32 : 32 + i % 16;
            for (unsigned mirror = 0; mirror <= 0x800000; mirror += 0x800000) {
                snes_cpuWrite(s, a + mirror, 99);
                if (!split && !mode && i >= 32) {
                    assert(snes_cpuRead(s, a + mirror) == 99);
                } else {
                    assert(snes_cpuRead(s, a + mirror) == page);
                    assert(snes_cpuRead(s, a + mirror + 32767) == page + 128);
                }
            }
        }
    }
    for (unsigned i = 0x70; i < 0x78; ++i) {
        snes_cpuWrite(s, i << 16, 0x12);
        assert(!snes_cpuRead(s, i << 16) && !snes_cpuRead(s, (i << 16) | 0x7fff));
    }
    unsigned gaps[] = {0x005fff, 0x406000, 0x408000, 0x6fffff, 0x708000, 0xc07f52};
    for (unsigned i = 0; i < sizeof gaps / sizeof *gaps; ++i) {
        s->openBus = 0x5a;
        assert(snes_cpuRead(s, gaps[i]) == 0x5a);
    }
}

#ifdef CX4_FAST
static void mapping(Snes *s) {
    snes_reset(s, true);
    Cart *c = s->cart;
    Cx4 *d = c->deviceState;
    BusPage *page = &c->pages[0x208000 >> 13];
    assert(snes_cpuRead(s, 0x208000) == 0 && page->read);
    unsigned size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    snes_cpuWrite(s, 0xbf6f52, 0);
    assert(!page->read && snes_cpuRead(s, 0x208000) == 32 && page->read);
    assert(snes_loadState(s, state, size));
    assert(!page->read && snes_cpuRead(s, 0x208000) == 0 && page->read);
    free(state);
    // Prime the vector page, then revoke it and every alias on a fill.
    snes_cpuRead(s, 0xffea);
    snes_cpuWrite(s, 0x7f6a, 0x39);
    snes_cpuWrite(s, 0x7f4a, 0x80);
    snes_cpuWrite(s, 0x7f48, 0);
    assert(!page->read && !d->count && snes_cpuRead(s, 0xffea) == 0x39);
    snes_cpuWrite(s, 0x7f55, 0);
    assert(!snes_cpuRead(s, 0x208000) && page->read);
    snes_cpuWrite(s, 0x7f5d, 0);
    assert(!page->read && !d->count);
    snes_reset(s, true);
    for (unsigned bank = 0; bank < 64; ++bank) snes_cpuRead(s, (bank << 16) | 0x8000);
    assert(d->count == 32);
    snes_reset(s, true);
    for (unsigned bank = 0; bank < 64; ++bank) assert(!c->pages[bank * 8 + 4].read);
    puts("PASS mapping capacity, ROM switch, restore, vectors, suspension, resume and reset");
}
#endif

static void memory(Snes *s) {
    for (unsigned i = 0; i < 3072; ++i) snes_cpuWrite(s, 0x806000 + i, 1 + i % 251);
    snes_cpuWrite(s, 0x7e6000, 0x77);
    assert(snes_cpuRead(s, 0x7e6000) == 0x77);
    for (unsigned i = 0; i < 3072; ++i) assert(snes_cpuRead(s, 0x3f7000 + i) == 1 + i % 251);
    for (unsigned i = 0; i < 48; ++i) snes_cpuWrite(s, 0x7fc0 + i, i + 10);
    for (unsigned i = 0; i < 48; ++i) assert(snes_cpuRead(s, 0xbf6f80 + i) == i + 10);
    for (unsigned i = 0; i < 32; ++i) {
        snes_cpuWrite(s, 0x6f60 + i, i + 1);
        assert(snes_cpuRead(s, 0x807f60 + i) == i + 1);
    }
    assert(snes_cpuRead(s, 0x00fffd) == 0x80); // idle vectors still come from ROM
    const uint8_t masks[] = {1,255,255,255,3,255,127,255,0x77,1,1};
    for (unsigned i = 0; i < sizeof masks; ++i) {
#ifdef CX4_TIMING
        if (i == 0 || i == 7) continue; // live cache and CPU triggers tested separately
#endif
        snes_cpuWrite(s, 0x7f48 + i, 255);
        assert(snes_cpuRead(s, 0xbf6f48 + i) == masks[i]);
    }
    unsigned holes[] = {0x6c00, 0x7f3f, 0x7f5e, 0x7fb0, 0x7fbf, 0x7ff0, 0x7fff};
    for (unsigned i = 0; i < sizeof holes / sizeof *holes; ++i) {
        snes_cpuWrite(s, holes[i], 255);
        assert(!snes_cpuRead(s, holes[i]));
    }
    snes_cpuWrite(s, 0x7f52, 0);
    snes_reset(s, true);
    assert(!snes_cpuRead(s, 0x6000) && !snes_cpuRead(s, 0x7f7f) && !snes_cpuRead(s, 0x7faf));
    assert(snes_cpuRead(s, 0x7f52) == 1 && snes_cpuRead(s, 0x7f50) == 0x33);
    assert(!s->cart->irq && s->cartEvent == UINT64_MAX);
}

// Trace only the first write to each trigger in the native test process.
static const CartDevice *original;
static unsigned frame, seen, polls;
static uint8_t trace_read(Cart *c, uint8_t bank, uint16_t a) {
    if (!(bank & 0x40) && (a | 0x1000) == 0x7f5e) ++polls;
    return original->read(c, bank, a);
}

static void trace_write(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    original->write(c, bank, a, v);
    if ((bank & 0x40) || a < 0x6000 || a >= 0x8000) return;
    unsigned port = a | 0x1000;
    unsigned bit = port == 0x7f47 ? 1 : port == 0x7f48 ? 2 : port == 0x7f4f ? 4 : 0;
    if (!bit || (seen & bit)) return;
    seen |= bit;
    const uint8_t *io = ((Cx4 *)c->deviceState)->io;
    unsigned base = io[9] | (io[10] << 8) | (io[11] << 16);
    unsigned page = io[13] | (io[14] << 8);
    unsigned entry = (base + (page << 9) + 2 * io[15]) & 0xffffff;
    printf("Frame %u, clock %llu, $%02X:%04X = $%02X, base $%06X, page $%04X, "
           "PC $%02X, address $%06X, %u prior status reads\n", frame,
           (unsigned long long)c->snes->cycles, bank, a, v, base, page, io[15], entry, polls);
}

static void trace(const char *path) {
    FILE *f = fopen(path, "rb");
    assert(f);
    uint8_t *rom = malloc(0x200200);
    size_t n = fread(rom, 1, 0x200200, f);
    assert(fgetc(f) == EOF && !ferror(f));
    fclose(f);
    unsigned prefix = n % 32768;
    Snes *s = snes_init();
    assert((!prefix || prefix == 512) && snes_loadRom(s, rom + prefix, n - prefix));
    free(rom);
    assert(s->cart->type == 8);
    original = s->cart->device;
    CartDevice traced = *original;
    traced.write = trace_write;
    traced.read = trace_read;
    s->cart->device = &traced;
    for (frame = 1; frame <= 180 && !(seen & 4); ++frame) snes_runFrame(s);
    assert(seen & 4);
    snes_free(s);
}

int main(int argc, char **argv) {
    Snes *split = board(0x180000), *single = board(0x200000);
    banks(split, true);
    banks(single, false);
    memory(split);
    memory(single);
#ifdef CX4_FAST
    mapping(split);
#endif
#ifdef CX4_CPU
    extern void check_cx4_cpu(Snes *);
    check_cx4_cpu(split);
#endif
#ifdef CX4_TIMING
    extern void check_cx4_timing(Snes *, Snes *);
    check_cx4_timing(split, single);
#elif defined(CX4_CACHE)
    extern void check_cx4_cache(Snes *);
    check_cx4_cache(split);
#endif
#ifdef REFERENCE
    extern void check_cx4_reference(void);
    check_cx4_reference();
#endif
    snes_free(split);
    snes_free(single);
    puts("PASS CX4 bank edges, ROM selection, mirrors, idle ports and reset");
    if (argc > 1) trace(argv[1]);
}
