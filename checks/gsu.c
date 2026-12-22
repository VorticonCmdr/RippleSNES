// Assert chip-internal effects without exposing debug exports in Wasm.
#include "gsu.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static Snes *board(unsigned exponent) {
    unsigned size = 1024u << exponent;
    uint8_t *rom = calloc(1, size);
    for (unsigned i = 0; i < size; i += 0x8000) {
        rom[i + 0x1234] = 0x80 + (i >> 15);
        rom[i + 0x7fff] = 0x40 + (i >> 15);
    }
    rom[0] = 0x78;
    rom[0x7fd5] = 0x20;
    rom[0x7fd6] = 0x13;
    rom[0x7fd7] = exponent;
    rom[0x7fdc] = rom[0x7fdd] = 0xff;
    rom[0x7ffd] = 0x80;
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, size));
    free(rom);
    assert(s->cart->type == 5 && s->cart->ramSize == 32768);
    return s;
}

static uint8_t read_bus(Snes *s, unsigned a) {
    s->openBus = 0x57;
    return snes_cpuRead(s, a);
}

static void map(Snes *s, unsigned banks) {
    snes_write(s, 0x608000, 0xa5);
    snes_write(s, 0x7e0000, 0x9e);
    snes_write(s, 0x7f0000, 0x9f);
    snes_write(s, 0x60ffff, 0x5a);
    for (unsigned i = 0; i < 256; i++) {
        unsigned base = i << 16, b = i & 127;
        if (i == 0x7e || i == 0x7f) {
            assert(read_bus(s, base) == i + 0x20);
            continue;
        }
        if (b < 0x40) {
            assert(read_bus(s, base | 0x303b) == 1);
            assert(read_bus(s, base | 0x3300) == 0x57);
            assert(read_bus(s, base | 0x6000) == 0x57);
        }
        if (b >= 0x60) {
            assert(read_bus(s, base) == 0xa5);
            assert(read_bus(s, base | 0x8000) == 0xa5);
            assert(read_bus(s, base | 0x7fff) == 0x5a);
            assert(read_bus(s, base | 0xffff) == 0x5a);
        } else {
            unsigned n = b % banks;
            assert(read_bus(s, base | 0x9234) == (b < 32 ? 0x80 + n : 0x57));
            assert(read_bus(s, base | 0xffff) == (b < 32 ? 0x40 + n : 0x57));
        }
    }
}

static void grants(Snes *s) {
    Cart *c = s->cart;
    uint8_t value = 0;
    for (unsigned mask = 0; mask <= 0x18; mask += 8) {
        snes_write(s, 0x303a, mask);
        assert(!gsu_read(c, 0x1234, &value));
        assert(!gsu_write(c, 0x700010, 1));
        snes_write(s, 0x700010, 0x45);
        snes_write(s, 0x3030, GSU_GO);
        bool rom = mask & GSU_RON, ram = mask & GSU_RAN;
        assert(gsu_read(c, 0x019234, &value) == rom);
        if (rom) assert(value == 0x81);
        assert(gsu_read(c, 0x409234, &value) == rom);
        if (rom) assert(value == 0x81);
        assert(gsu_read(c, 0x401234, &value) == rom);
        if (rom) assert(value == 0x80);
        assert(gsu_write(c, 0x718010, 0x9a) == ram);
        assert(gsu_read(c, 0x700010, &value) == ram);
        if (ram) assert(value == 0x9a);
        assert(read_bus(s, 0x009234) == (rom ? 4 : 0x80));
        assert(read_bus(s, 0xe00010) == (ram ? 0x57 : 0x45));
        snes_write(s, 0x700010, 0x23);
        snes_write(s, 0x3030, 0);
        assert(read_bus(s, 0xe00010) == (ram ? 0x9a : 0x23));
        assert(read_bus(s, 0x009234) == 0x80);
    }
}

static void hdma(Snes *s) {
    // HDMA initialization reads a repeat count from $60:1234. With RAM
    // owned by the chip the fetch instead samples the CPU's open bus.
    for (unsigned granted = 0; granted < 2; ++granted) {
        snes_reset(s, true);
        snes_write(s, 0x601234, 0x37);
        snes_write(s, 0x4302, 0x34);
        snes_write(s, 0x4303, 0x12);
        snes_write(s, 0x4304, 0x60);
        snes_write(s, 0x420c, 1);
        snes_write(s, 0x303a, granted ? GSU_RAN : 0);
        snes_write(s, 0x3030, GSU_GO);
        snes_runCycles(s, 20);
        assert(s->dma->hdmaInitRequested);
        s->openBus = 0x52;
        snes_cpuIdle(s, false);
        assert(s->dma->channel[0].repCount == (granted ? 0x52 : 0x37));
    }
}

static void registers(Snes *s) {
    Cart *c = s->cart;
    Gsu *g = c->deviceState;
    snes_reset(s, true);
    for (unsigned a = 0x3000; a <= 0x32ff; ++a)
        assert(snes_read(s, a) == (a == 0x303b));
    for (unsigned i = 0; i < 512; i++) {
        snes_write(s, 0xbf3100 + i, i);
        assert(snes_read(s, 0x3f3100 + i) == (uint8_t)i);
        assert(g->valid == (uint32_t)((UINT64_C(1) << ((i + 1) / 16)) - 1));
    }
    g->cbr = 0x1f0;
    assert(snes_read(s, 0x3100) == 0xf0 && snes_read(s, 0x3110) == 0);
    snes_write(s, 0x3034, 0xff);
    assert(!g->valid && g->pbr == 0x7f);
    snes_write(s, 0x310f, 0x99);
    assert(g->valid == 0x80000000u && g->cache[511] == 0x99);
    snes_write(s, 0x301e, 0x23);
    assert(!g->sfr);
    snes_write(s, 0x301f, 0x81);
    assert(g->sfr == GSU_GO && g->r[15] == 0x8123);
    snes_write(s, 0x301e, 0xff);
    snes_write(s, 0x310f, 0x21);
    snes_write(s, 0x303a, 0xff);
    assert(g->r[15] == 0x8123 && g->cache[511] == 0x99 && g->scmr == 0x18);
    assert(read_bus(s, 0x301e) == 0x57 && read_bus(s, 0x310f) == 0x57);
    assert(read_bus(s, 0x303b) == 1);
    snes_write(s, 0x3030, 0);
    assert(!g->valid && !g->cbr && g->cache[511] == 0x99);
    for (unsigned a = 0x3033; a <= 0x303c; ++a) snes_write(s, a, 0xff);
    assert(g->bramr == 1 && g->cfgr == 0xa0 && g->scbr == 0xff);
    assert(g->clsr == 1 && g->scmr == 0x3f && !g->rambr && !g->rombr);
    assert(snes_read(s, 0x303b) == 1);
    // Stand in for a device-generated IRQ. A low-byte read leaves it set.
    g->sfr |= GSU_IRQ;
    cart_irq(c, true);
    assert(!snes_read(s, 0x3030) && s->cpu->irqWanted);
    assert(snes_read(s, 0x3031) == 0x80 && !s->cpu->irqWanted);
    assert(!snes_read(s, 0x3031));
}

static void buffer(Snes *s) {
    snes_reset(s, true);
    Gsu *g = s->cart->deviceState;
    snes_write(s, 0x301c, 0x34);
    snes_write(s, 0x301d, 0x12);
    snes_runCycles(s, 8);
    assert(g->sfr & GSU_R); // no grant
    snes_write(s, 0x303a, GSU_RON);
    snes_write(s, 0x3030, GSU_GO);
    assert(snes_read(s, 0x3030) == GSU_GO && g->romData == 0x80);
    snes_write(s, 0x3030, 0);
    snes_write(s, 0x301c, 0x35);
    snes_write(s, 0x3030, GSU_GO);
    snes_runCycles(s, 4);
    assert(g->sfr & GSU_R);
    int size = snes_saveState(s, NULL);
    uint8_t *data = malloc(size);
    assert(snes_saveState(s, data) == size);
    snes_runCycles(s, 2);
    assert(!(g->sfr & GSU_R) && !g->romData);
    assert(snes_loadState(s, data, size));
    assert(g->romData == 0x80 && (g->sfr & GSU_R));
    snes_runCycles(s, 2);
    assert(!(g->sfr & GSU_R) && !g->romData);
    free(data);
}

int main(void) {
    for (unsigned exponent = 9; exponent <= 10; ++exponent) {
        Snes *s = board(exponent);
        map(s, 1u << (exponent - 5));
        grants(s);
        hdma(s);
        registers(s);
        buffer(s);
        snes_free(s);
    }
    puts("PASS MARIO bank decode, ownership, HDMA, registers, cache, IRQ and pending ROM read");
}
