// Native differential tests. bus.py adds B-bus observation calls to the
// temporary snes.c in both builds. Include it here to test access timing.
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "snes.h"

static unsigned observations, accelerated;
static void observe(Snes *s, unsigned reg, unsigned value) {
    uint32_t row[] = {
        s->cycles, s->frames, s->vPos, s->hPos, reg, value, s->openBus,
        s->dma->dmaState, s->dma->hdmaInitRequested, s->dma->hdmaRunRequested,
        s->inIrq, s->inNmi, s->autoJoyTimer
    };
    fwrite(row, sizeof row, 1, stdout);
    ++observations;
}
#include "snes.c"

static void snapshot(Snes *s) {
    StateHandler *sh = sh_init(true, NULL, 0);
    Snes *copy = malloc(sizeof *copy);
    *copy = *s;
    snes_handleState(copy, sh);
    fwrite(sh->data, 1, sh->offset, stdout);
    free(copy);
    sh_free(sh);
}

static void probe(Snes *s, unsigned a) {
    s->openBus = (a ^ (a >> 12)) & 255;
    uint8_t before = snes_read(s, a);
    uint8_t bus = s->openBus;
    snes_write(s, a, before ^ 0x96);
    uint8_t written = s->openBus;
    uint8_t after = snes_read(s, a);
    uint8_t row[] = {snes_getAccessTime(s, a), before, bus, written, after, s->openBus};
    fwrite(row, sizeof row, 1, stdout);
}

static void boundaries(Snes *s, uint8_t *rom, unsigned mapper, unsigned ram) {
    unsigned length = mapper == 3 ? 0x800000 : mapper == 2 ? 0x400000 : 0x200000;
    cart_load(s->cart, mapper, rom, length, ram);
    snes_reset(s, true);
    for (unsigned fast = 0; fast < 2; ++fast) {
        snes_cpuWrite(s, 0x80420d, fast);
        for (unsigned bank = 0; bank < 256; ++bank) {
            unsigned base = bank << 16;
            for (unsigned a = 0; a < 65536; a += 8192) {
                probe(s, base + a);
                probe(s, base + a + 8191);
            }
            // WRAM port, joypad, arithmetic/IRQ and DMA register boundaries.
            const uint16_t edges[] = {
                0x20ff,0x2100,0x213f,0x2140,0x217f,0x2180,0x2183,0x2184,
                0x21ff,0x2200,0x4015,0x4016,0x4017,0x4018,0x41ff,0x4200,
                0x4210,0x4211,0x421f,0x4220,0x42ff,0x4300,0x437f,0x4380
            };
            for (unsigned j = 0; j < sizeof edges / sizeof *edges; ++j) probe(s, base + edges[j]);
        }
        probe(s, 0x1000000); // 24-bit wrap
        probe(s, 0x1ffffff);
        for (unsigned a = 0; a < 8192; ++a)
            probe(s, (mapper == 1 ? 0x700000 : 0x6000) + a);
        snapshot(s);
    }
}

static void registers(Snes *s) {
    snes_reset(s, true);
    snes_cpuWrite(s, 0x2181, 0xff);
    snes_cpuWrite(s, 0x2182, 0xff);
    snes_cpuWrite(s, 0x2183, 1);
    snes_cpuWrite(s, 0x802180, 0x97);
    assert(s->ramAdr == 0 && snes_cpuRead(s, 0x7fffff) == 0x97);
    s->inIrq = s->inNmi = true;
    assert(snes_cpuRead(s, 0x804210) & 128);
    assert(snes_cpuRead(s, 0x4211) & 128);
    assert(!s->inIrq && !s->inNmi);
    snes_cpuWrite(s, 0x4202, 31);
    snes_cpuWrite(s, 0x4203, 9);
    assert(snes_cpuRead(s, 0x4216) == 23 && snes_cpuRead(s, 0x4217) == 1);
    snapshot(s);
}

static void channel(Snes *s, unsigned id, uint8_t mode, uint8_t reg,
                    uint8_t bank, uint16_t addr, uint16_t size) {
    uint8_t fields[] = {mode, reg, addr, addr >> 8, bank, size, size >> 8, 0x7e};
    for (unsigned i = 0; i < sizeof fields; ++i)
        snes_write(s, 0x4300 + id * 16 + i, fields[i]);
}

static void transfer(Snes *s, unsigned id) {
    snes_reset(s, true);
    s->palTiming = id & 1;
    s->autoJoyTimer = 254;
    s->hIrqEnabled = id & 2;
    s->hTimer = 92;
    s->hPos = (unsigned[]){0, 12, 496, 532, 1088, 1356}[id % 6];
    s->ram[0] = 0x83;
    s->ram[1] = 0x50;
    s->ram[2] = 0x60;
    s->ram[3] = 0;
    s->ram[4] = 0x77;
    s->ram[5] = 0x44;
    s->ram[6] = 0x82;
    s->ram[7] = 0x0f;
    s->ram[8] = 0x03;
    s->ram[9] = 0;
    for (unsigned i = 0x100; i < 0x20000; ++i) s->ram[i] = i * 19;
    // Sparse HDMA, indirect terminator, cancellation of a pending channel.
    channel(s, 3, 0x40, 0x2d, 0x7e, 0, 0);
    channel(s, 7, 0, 0x2c, 0x7e, id & 1 ? 3 : 6, 0);
    if (id & 4) snes_write(s, 0x420c, 0x88);
    uint8_t mode = (id & 7) | (id & 24) | ((id & 32) ? 128 : 0);
    uint16_t addr = id & 16 ? 0x0007 : 0xfff9;
    channel(s, 0, mode, id & 32 ? 0x39 : 0x18, 0x7f, addr, id == 0 ? 0 : 513);
    channel(s, 2, 1, 0x18, 0x80, 0x9ffb, 960);
    channel(s, 5, 0, 0x80, 0x7e, 0xfffd, 7); // WRAM to WRAM conflict
    channel(s, 6, 0, 0x22, 0x00, id & 1 ? 0x420a : 0x21fe, 8);
    snes_cpuWrite(s, 0x420b, 0x65 | (id & 4 ? 8 : 0));
    if (id & 4) s->dma->hdmaInitRequested = true;
    // Rebuild derived masks from a save made before the first DMA wait.
    StateHandler *save = sh_init(true, NULL, 0);
    dma_handleState(s->dma, save);
    dma_reset(s->dma);
    StateHandler *load = sh_init(false, save->data, save->offset);
    dma_handleState(s->dma, load);
    sh_free(load);
    sh_free(save);
    snes_cpuIdle(s, false);
    assert(s->dma->dmaState == 2);
    snes_cpuRead(s, 0x808000);
    assert(!s->dma->dmaState);
    snapshot(s);
}

int main(void) {
    Snes *s = snes_init();
    uint8_t *rom = malloc(0x800000);
    uint32_t state = 17;
    for (unsigned i = 0; i < 0x800000; ++i) {
        state = state * 1664525u + 1013904223u;
        rom[i] = state >> 24;
    }
    for (unsigned mapper = 1; mapper <= 3; ++mapper) {
        const unsigned ram[] = {0, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288};
        for (unsigned i = 0; i < sizeof ram / sizeof *ram; ++i)
            boundaries(s, rom, mapper, ram[i]);
    }
    registers(s);
    for (unsigned i = 0; i < 64; ++i) transfer(s, i);
#ifdef DMA_SPAN
    assert(accelerated > 0);
#endif
    fprintf(stderr, "%u observations, %u transfers in spans\n", observations, accelerated);
    snes_free(s);
    free(rom);
    return ferror(stdout) || fflush(stdout);
}
