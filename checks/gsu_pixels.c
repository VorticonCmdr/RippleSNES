#include "gsu.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

extern void replay(Snes *, unsigned);

static Gsu *start(Snes *s, unsigned fast, unsigned mode, unsigned base,
                  const uint8_t *program, unsigned length) {
    snes_reset(s, true);
    assert(length < 512);
    for (unsigned i = 0; i < 0x8000; i++)
        s->cart->ram[i] = (i * 13 + (i >> 7)) ^ 0xab;
    for (unsigned i = 0; i < length + 1 || (i & 15); ++i)
        snes_write(s, 0x3100 + i, i < length ? program[i] : 1);
    snes_write(s, 0x3038, base);
    snes_write(s, 0x3039, fast);
    snes_write(s, 0x303a, mode | GSU_RAN);
    snes_write(s, 0x301f, 0);
    return s->cart->deviceState;
}

static void partial(Snes *s) {
    // Change x=2 twice, then read the updated pixel back into R3.
    const uint8_t program[] = {
        0xa1,2, 0xa0,2,0x4e,0x4c, 0xa1,2, 0xa0,1,0x4e,0x4c,
        0xa1,2, 0x13,0x3d,0x4c,0
    };
    Gsu *g = start(s, 0, 0, 0, program, sizeof program);
    uint8_t *ram = s->cart->ram;
    ram[0] = 0x4f;
    ram[1] = 0xff;
    snes_runCycles(s, 26);
    assert(g->pixels.primary.mask == 0x20 && g->r[1] == 3 && ram[0] == 0x4f);
    replay(s, 16); // first merge read complete
    assert(g->pixels.plane == 1 && gsu_pixel_busy(g) && !g->r[3]);
    snes_write(s, 0x303a, 0);
    snes_runCycles(s, 40);
    assert(s->cartEvent == UINT64_MAX && g->dst == 3 && g->r[1] == 2);
    snes_write(s, 0x700001, 0x74); // CPU updates the as-yet unread plane
    snes_write(s, 0x303a, GSU_RAN);
    replay(s, 12);
    assert(ram[0] == 0x6f && ram[1] == 0x74 && !g->r[3]);
    replay(s, 14);
    assert(ram[1] == 0x54 && !g->r[3] && g->pixels.plane == 1);
    replay(s, 8);
    assert(g->r[3] == 1 && g->r[1] == 2 && !(g->sfr & 10) && s->cart->irq);

    // STOP doesn't substitute for the software's final RPIX.
    const uint8_t last[] = {0xa0,3,0x4e,0x4c,0};
    g = start(s, 1, 0, 0, last, sizeof last);
    snes_runCycles(s, 100);
    assert(s->cart->irq && g->pixels.primary.mask == 0x80 && ram[1] == 0xa6);
    // A full row, on the other hand, drains before STOP releases RAM.
    const uint8_t full[] = {0xa0,1,0x4e,0x4c,0x4c,0x4c,0x4c,0x4c,0x4c,0x4c,0x4c,0};
    g = start(s, 1, 0, 0, full, sizeof full);
    snes_runCycles(s, 20);
    assert(!s->cart->irq && ram[0] == 255 && ram[1] == 0xa6);
    replay(s, 6);
    assert(s->cart->irq && ram[1] == 0 && g->r[1] == 8);
    puts("PASS pixel retransfers, delayed writeback, STOP, RAM grants and mid-plane restore");
}

static void contention(Snes *s) {
    // At 8 bpp the second group fills before the first can drain.
    // Revoke RAM, then check that the eighth PLOT is retried once.
    uint8_t spans[21] = {0xa0,0x55,0x4e};
    memset(spans + 3, 0x4c, 16);
    Gsu *g = start(s, 1, 3, 0, spans, sizeof spans);
    snes_runCycles(s, 14);
    snes_write(s, 0x303a, 0);
    snes_runCycles(s, 80);
    assert(g->r[1] == 15 && g->pixels.primary.mask == 0xfe && g->pipeline == 0x4c);
    assert(s->cartEvent == UINT64_MAX);
    snes_write(s, 0x303a, GSU_RAN);
    replay(s, 128);
    assert(g->r[1] == 16 && s->cart->irq);
    for (unsigned i = 0; i < 4; ++i) {
        for (unsigned tile = 0; tile <= 16; tile += 16) {
            uint8_t *pair = s->cart->ram + 64 * tile + 16 * i;
            assert(pair[0] == 255 && !pair[1]);
        }
    }

    // RPIX without a preceding PLOT must fetch live RAM, and an R14
    // destination must start the usual ROM request before GETB.
    const uint8_t read[] = {0x1e,0x3d,0x4c,0xef,0};
    g = start(s, 1, 0, 0, read, sizeof read);
    s->cart->rom[2] = 0x83;
    snes_write(s, 0x303a, GSU_RON);
    snes_runCycles(s, 64);
    assert(!g->r[14] && g->dst == 14 && !s->cart->irq);
    snes_write(s, 0x700000, 0);
    snes_write(s, 0x700001, 128);
    snes_write(s, 0x303a, GSU_RON | GSU_RAN);
    replay(s, 64);
    assert(g->r[14] == 2 && g->r[0] == 0x83 && s->cart->irq);
    puts("PASS double-buffer stalls, live RAM read and RPIX to R14");
}

static void layouts(Snes *s) {
    // Tile (17,11), pixel (3,1) lies in the upper right object quadrant.
    // The high screen base makes all these examples wrap physical RAM.
    const unsigned heights[] = {0, 4, 32, 36, 0};
    const unsigned tiles[] = {283, 351, 419, 433, 433};
    for (unsigned i = 0; i < 5; ++i) {
        uint8_t program[] = {
            0xa0,i == 4 ? 16 : 0,0x3d,0x4e, 0xa0,5,0x4e,
            0xa1,139,0xa2,89,0x4c, 0xa1,139,0x13,0x3d,0x4c,0
        };
        Gsu *g = start(s, 1, heights[i] | 1, 31, program, sizeof program);
        memset(s->cart->ram, 0, 0x8000);
        snes_runCycles(s, 256);
        unsigned address = (0x7c00 + 32 * tiles[i] + 2) & 0x7fff;
        assert(s->cart->irq && g->r[3] == 5);
        assert(s->cart->ram[address] == 16 && s->cart->ram[address + 16] == 16);
    }
    puts("PASS column strides, object mode, CMODE override and RAM mirroring");
}

static void colors(Snes *s) {
    // Transparent PLOT still increments all 16 bits of X. $fc is
    // transparent in 2 bpp on MARIO, even though its low nibble is nonzero.
    const uint8_t transparent[] = {0xa1,255,0xa0,0xfc,0x4e,0x3e,0x4c,0};
    Gsu *g = start(s, 0, 0, 0, transparent, sizeof transparent);
    snes_runCycles(s, 64);
    assert(s->cart->irq && !g->r[1] && !g->pixels.primary.mask);
    // Freeze the high nibble, then select the high nibble of the source.
    const uint8_t select[] = {
        0xa0,0xa3,0x4e, 0xa0,8,0x3d,0x4e, 0xa0,0x64,0x4e,0x4c,
        0xa0,4,0x3d,0x4e, 0xa0,0x7d,0x4e,0x4c,
        0xa1,0,0x13,0x3f,0x4c, 0xd1,0x14,0x3d,0x4c,0
    };
    g = start(s, 1, 3, 0, select, sizeof select);
    snes_runCycles(s, 512);
    assert(s->cart->irq && g->r[3] == 0xa4 && g->r[4] == 0xa7 && !(g->sfr & 10));
    // Dithering tests transparency before selecting the odd pixel's nibble.
    const uint8_t zero[] = {0xa0,2,0x3d,0x4e,0xa0,1,0x4e,0x4c,0x4c,0xa1,1,0x3d,0x4c,0};
    g = start(s, 1, 1, 0, zero, sizeof zero);
    snes_runCycles(s, 512);
    assert(s->cart->irq && !g->r[0] && (g->sfr & 10) == 2);
    puts("PASS transparency, R1 wrap, high nibble, freeze, dither, ALT2/3 and RPIX flags");
}

#ifdef REFERENCE
extern uint8_t reference_pixels(Gsu *, uint8_t *);

static void compare_pixels(Snes *s) {
    uint8_t expected[0x8000];
    unsigned count = 0;
    for (unsigned fast = 0; fast < 2; ++fast)
    for (unsigned mode = 0; mode < 4; ++mode)
    for (unsigned layout = 0; layout < 4; ++layout)
    for (unsigned por = 0; por < 32; ++por) {
        uint8_t program[512] = {0xa0,0xba,0x4e,0xa0,por,0x3d,0x4e};
        unsigned n = 7;
        for (unsigned i = 0; i < 16; ++i) {
            unsigned x = i * 17, y = (i * 71 + 127) & 255;
            // Keep the 2 bpp transparency exception in its dedicated test.
            uint8_t span[] = {0xa1,x,0xa2,y,0xa0,i ? (i * 19) | 0x11 : 0,0x4e};
            memcpy(program + n, span, sizeof span);
            n += sizeof span;
            for (unsigned j = 0; j < 1 + (i % 12); ++j) program[n++] = 0x4c;
        }
        const uint8_t finish[] = {0xa1,255,0x13,0x3d,0x4c,0};
        memcpy(program + n, finish, sizeof finish);
        Gsu *g = start(s, fast, mode | (layout & 1) * 4 | (layout >> 1) * 32,
                       por, program, n + sizeof finish);
        memcpy(expected, s->cart->ram, sizeof expected);
        uint8_t result = reference_pixels(g, expected);
        snes_runCycles(s, 8192);
        assert(s->cart->irq && g->r[3] == result);
        assert(!memcmp(expected, s->cart->ram, sizeof expected));
        ++count;
    }
    printf("PASS %u ares pixel programs, RPIX and all 32 KiB of RAM each\n", count);
}
#endif

void pixel_tests(Snes *s) {
    partial(s);
    contention(s);
    layouts(s);
    colors(s);
#ifdef REFERENCE
    compare_pixels(s);
#endif
}
