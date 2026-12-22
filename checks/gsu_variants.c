#include "gsu.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern void replay(Snes *, unsigned);

static Snes *variant(unsigned model, unsigned exponent) {
    unsigned length = model == 1 ? 0x100000 : 0x200000;
    uint8_t *rom = calloc(1, length);
    rom[0] = 0x78;
    rom[0x7fbd] = exponent;
    rom[0x7fd5] = 0x20;
    rom[0x7fd6] = 0x14;
    rom[0x7fd7] = model == 1 ? 10 : 11;
    rom[0x7fda] = 0x33;
    rom[0x7fdc] = rom[0x7fdd] = 0xff;
    rom[0x7ffd] = 0x80;
    rom[length - 1] = 0x42;
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, length));
    free(rom);
    assert(s->cart->device->model == model && s->cart->ramSize == (1024u << exponent));
    assert(snes_read(s, 0x303b) == 4);
    return s;
}

static void mapping(Snes *s, unsigned model, unsigned exp) {
    assert(snes_read(s, 0x3fffff) == 0x42 && snes_read(s, 0x5fffff) == 0x42);
    snes_write(s, 0xbf6123, 0xab);
    assert(snes_read(s, 0x700123) == 0xab);
    snes_write(s, 0x710123, 0xcd);
    assert(snes_read(s, 0x710123) == 0xcd);
    uint8_t first = exp == 7 ? 0xab : 0xcd;
    assert(snes_read(s, 0x006123) == first);
    snes_write(s, 0x708123, 0x56);
    assert(snes_read(s, 0x3f6123) == (exp == 5 ? 0x56 : first));
    // The upper CPU banks select unpopulated sockets on 1CB.
    s->openBus = 0x87;
    assert(snes_read(s, 0xdfffff) == (model == 1 ? 0x42 : 0x87));
    snes_write(s, 0xf00012, 0x73);
    assert(snes_read(s, 0x700012) == (model == 1 ? 0x73 : 0));
    snes_write(s, 0x600012, 0x91);
    assert(snes_read(s, 0x700012) != 0x91);
    snes_write(s, 0x303a, GSU_RAN | GSU_RON);
    snes_write(s, 0x301f, 0x80);
    assert(snes_read(s, 0x5ffffe) == 12 && snes_read(s, 0x008004) == 4);
    snes_write(s, 0x006001, 0x55);
    s->openBus = 0x61;
    assert(snes_read(s, 0x700001) == 0x61 && !s->cart->ram[1]);
    uint8_t v;
    assert(gsu_read(s->cart, 0x5fffff, &v) && v == 0x42);
    assert(gsu_write(s->cart, 0x710001, 0xda));
    snes_write(s, 0x3030, 0);
    assert(snes_read(s, 0x006001) == (exp == 7 ? 0 : 0xda));
    assert(snes_read(s, 0x710001) == 0xda);
}

static void timing(Snes *s, bool fast) {
    Gsu *g = s->cart->deviceState;
    unsigned k = fast ? 1 : 2, m = fast ? 5 : 6;
    snes_reset(s, true);
    snes_write(s, 0x3039, fast);
    snes_write(s, 0x303a, GSU_RON);
    memcpy(s->cart->rom + 5, (uint8_t[]){0xf1,0x34,0x12,0}, 4);
    snes_write(s, 0x301e, 5);
    snes_write(s, 0x301f, 0);
    snes_runCycles(s, 16 * m - 2);
    assert(g->timing.fill == 15 && !g->valid && g->cache[0] == 0x78);
    replay(s, 20);
    assert(g->valid == 1 && g->r[1] == 0x1234 && !(g->sfr & GSU_GO));
    g->cbr = 0x420;
    snes_write(s, 0x3030, 0);
    assert(!g->cbr && !g->valid);
    for (unsigned ms = 0; ms < 2; ++ms) {
        snes_reset(s, true);
        snes_write(s, 0x3039, fast);
        snes_write(s, 0x3037, ms * 32);
        snes_write(s, 0x3100, 0x81); // MULT R1
        snes_write(s, 0x3101, 0x9f); // FMULT
        snes_write(s, 0x310f, 1);
        snes_write(s, 0x301f, 0);
        unsigned duration = ((ms ? 7 : 12) * k + 1) & ~1u;
        snes_runCycles(s, duration - 2);
        assert(!s->cart->irq);
        snes_runCycles(s, 2);
        assert(s->cart->irq);
    }
}

static void high_plane(Snes *s) {
    // Separate code, data and pixel addressing. SCBR=$40 selects $71:0000.
    snes_reset(s, true);
    memset(s->cart->ram, 0, s->cart->ramSize);
    uint8_t program[16] = {0xa0,3,0x4e,0x4c,0xa1,0,0x13,0x3d,0x4c,0};
    for (unsigned i = 0; i < 16; ++i) snes_write(s, 0x3100 + i, program[i]);
    snes_write(s, 0x3038, 0x40);
    snes_write(s, 0x3039, 1);
    snes_write(s, 0x303a, GSU_RAN);
    snes_write(s, 0x301f, 0);
    snes_runCycles(s, 14);
    Gsu *g = s->cart->deviceState;
    assert(g->timing.pixelAt && g->pixels.secondary.address == 0x10000);
    replay(s, 80);
    assert(g->r[3] == 3 && s->cart->irq);
    assert(snes_read(s, 0x710000) == 0x80 && snes_read(s, 0x710001) == 0x80);
    assert(!snes_read(s, 0x700000) && !snes_read(s, 0x700001));
}

void variant_tests(void) {
    for (unsigned model = 1; model <= 2; ++model) {
        for (unsigned exp = model + 4; exp <= model + 5; exp++) {
            Snes *s = variant(model, exp);
            mapping(s, model, exp);
            timing(s, false);
            timing(s, true);
            if (exp == 7) high_plane(s);
            snes_free(s);
        }
        printf("PASS GSU-%u CPU and GSU mapping, grants, unaligned fill and both multipliers\n", model);
    }
}
