// Register-level witnesses. Keep the old answers executable to ensure that
// each changed assertion really distinguishes the two implementations.
#include "snes.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

#ifdef G12_COMPAT
#define EXPECT(before, after) (after)
#else
#define EXPECT(before, after) (before)
#endif

static Snes *s;
static Cpu *c;
static uint8_t rom[0x8000];

static void begin(void) {
    snes_reset(s, true);
    s->palTiming = false;
    c->resetWanted = false;
    c->e = c->mf = c->xf = true;
    c->pc = 0x8000;
    c->sp = 0x1ff;
    s->vPos = 5;
    s->hPos = 100;
}

static void trap(int opcode, int nativeVector, int emuVector, bool native) {
    begin();
    c->e = !native;
    c->d = true;
    c->k = 0x80;
    c->i = false;
    bool hardware = opcode < 0;
    if (hardware) {
        c->intWanted = true;
        c->nmiWanted = opcode == -1;
        c->irqWanted = !c->nmiWanted;
    } else s->cart->rom[0] = opcode;
    s->cart->rom[nativeVector & 0x7fff] = 0;
    s->cart->rom[(nativeVector & 0x7fff) + 1] = 0x90;
    s->cart->rom[emuVector & 0x7fff] = 0;
    s->cart->rom[(emuVector & 0x7fff) + 1] = 0x91;
    cpu_runOpcode(c);
    bool bank = native || EXPECT(true, false);
    assert(c->pc == (bank ? 0x9000 : 0x9100));
    assert(!c->k && c->i && !c->d && c->sp == (bank ? 0x1fb : 0x1fc));
    if (bank) assert(s->ram[0x1ff] == 0x80);
    assert(s->ram[c->sp + 3] == 0x80 && s->ram[c->sp + 2] == (hardware ? 0 : 2));
    assert((s->ram[c->sp + 1] & 0x38) == (!bank && hardware ? 0x28 : 0x38));
    c->irqWanted = false;
    s->cart->rom[c->pc & 0x7fff] = 0x40; // RTI
    cpu_runOpcode(c);
    assert(c->sp == 0x1ff && c->k == (bank ? 0x80 : 0));
    assert(c->pc == (hardware ? 0x8000 : 0x8002) && c->d && !c->i);
}

static void cpu_tests(void) {
    for (int native = 0; native <= 1; native++) {
        trap(0x00, 0xffe6, 0xfffe, native);
        trap(0x02, 0xffe4, 0xfff4, native);
        trap(-1, 0xffea, 0xfffa, native);
        trap(-2, 0xffee, 0xfffe, native);
        begin();
        c->e = !native;
        c->x = 0xab;
        s->cart->rom[0] = 0x9a; // TXS
        cpu_runOpcode(c);
        assert(c->sp == (native ? 0xab : EXPECT(0xab, 0x1ab)));
        c->a = 0x2389;
        s->cart->rom[1] = 0x1b; // TCS
        cpu_runOpcode(c);
        assert(c->sp == (native ? 0x2389 : EXPECT(0x2389, 0x189)));
        begin();
        c->e = !native;
        c->pc = 0x80fd;
        s->cart->rom[0xfd] = 0x80; // BRA +1 from $80ff
        s->cart->rom[0xfe] = 1;
        cpu_runOpcode(c);
        assert(c->pc == 0x8100 && s->cycles == (native ? 22 : EXPECT(22, 28)));
    }
    const uint8_t ops[] = {0xb5, 0xb6, 0xb2, 0xa1, 0xb1};
    for (unsigned i = 0; i < sizeof ops; ++i) {
        for (unsigned mode = 0; mode < 3; mode++) {
            begin();
            c->e = mode != 2;
            c->dp = mode == 1 ? 0x201 : 0x200;
            c->x = i == 0 || i == 3;
            c->y = i == 1;
            s->cart->rom[0] = ops[i];
            s->cart->rom[1] = 255 - (mode == 1) - (i == 3);
            s->ram[0x2ff] = 0x11;
            s->ram[0x200] = 4;
            s->ram[0x300] = 5;
            s->ram[0x411] = 4;
            s->ram[0x511] = 5;
            cpu_runOpcode(c);
            assert((i == 1 ? c->x : (c->a & 255)) == (mode ? 5 : EXPECT(5, 4)));
        }
    }
}

static void ports(void) {
    begin();
    assert(snes_read(s, 0x4213) == EXPECT(0, 255));
    snes_write(s, 0x4201, 0xff);
    snes_write(s, 0x4201, 0x45); // falling edge at line 5, dot 25
    assert(snes_read(s, 0x4213) == EXPECT(0, 0x45));
#ifdef G12_COMPAT
    int size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    snes_write(s, 0x4201, 0xff);
    assert(snes_loadState(s, state, size));
    free(state);
    assert(snes_read(s, 0x4213) == 0x45);
#endif
    s->vPos = 6;
    s->hPos = 160;
    snes_read(s, 0x2137);
    assert(snes_read(s, 0x213c) == EXPECT(40, 25));
    assert(snes_read(s, 0x213d) == EXPECT(6, 5));
    assert(snes_read(s, 0x213f) & 64);
    assert((snes_read(s, 0x213f) & 64) == EXPECT(0, 64));
    snes_write(s, 0x4201, 0x80);
    snes_read(s, 0x213f);
    assert(!(snes_read(s, 0x213f) & 64));
    snes_read(s, 0x2137);
    assert(snes_read(s, 0x213c) == 40 && snes_read(s, 0x213d) == 6);

    s->input1->currentState = 1;
    s->input2->currentState = 0;
    snes_write(s, 0x4016, 1);
    assert((snes_read(s, 0x4016) & 1) && (snes_read(s, 0x4016) & 1));
    s->input1->currentState = 0xa53;
    s->input2->currentState = 0x52c;
    snes_write(s, 0x4016, 0);
    snes_write(s, 0x4016, 0);
    for (int i = 0; i < 17; i++) {
        assert((snes_read(s, 0x4016) & 1) == ((EXPECT(0x18000, 0x10a53) >> i) & 1));
        assert((snes_read(s, 0x4017) & 31) == (28 | ((EXPECT(0x10000, 0x1052c) >> i) & 1)));
    }
    snes_write(s, 0xf00012, 0x6a);
    assert(snes_read(s, 0x700012) == EXPECT(0, 0x6a));
    snes_write(s, 0x700012, 0x9f);
    assert(snes_read(s, 0xf00012) == 0x9f);
}

static void transfer(unsigned address, uint8_t b, bool reverse) {
    dma_write(s->dma, 0x4300, reverse ? 0x80 : 0);
    dma_write(s->dma, 0x4301, b);
    dma_write(s->dma, 0x4302, address);
    dma_write(s->dma, 0x4303, address >> 8);
    dma_write(s->dma, 0x4304, address >> 16);
    dma_write(s->dma, 0x4305, 1);
    dma_write(s->dma, 0x4306, 0);
    dma_startDma(s->dma, 1, false);
    dma_handleDma(s->dma, 8);
    dma_handleDma(s->dma, 8);
    assert(!s->dma->channel[0].size);
}

static void dma_tests(void) {
    begin();
    s->inNmi = true;
    s->input1->latchedState = 1;
    transfer(0x804210, 0x80, false);
    assert(s->inNmi == EXPECT(false, true));
    assert(s->ram[0] == EXPECT(0x82, 0));
    transfer(0x4016, 0x80, false);
    assert(s->input1->latchedState == EXPECT(0x8000, 1));
    s->ram[2] = 0x80;
    transfer(0x4200, 0x80, true);
    assert(s->nmiEnabled == EXPECT(true, false));
    s->openBus = 0xa5;
    transfer(0x2100, 0x80, false);
    assert(s->ram[3] == EXPECT(0xa5, 0));
    s->openBus = 0x55;
    transfer(0x7e0200, 0x80, true);
    assert(s->ram[0x200] == EXPECT(0x55, 0));
    assert(s->ramAdr == 4);
    s->ram[0x4210] = 0x73; // full WRAM banks must bypass MMIO exclusions
    transfer(0x7e4210, 0, false);
    assert(s->ppu->brightness == 3);
    begin();
    s->inNmi = true;
    dma_write(s->dma, 0x4300, 0);
    dma_write(s->dma, 0x4302, 0x10);
    dma_write(s->dma, 0x4303, 0x42);
    dma_write(s->dma, 0x4304, 0);
    dma_startDma(s->dma, 1, true);
    s->dma->hdmaInitRequested = true;
    dma_handleDma(s->dma, 8);
    assert(s->inNmi == EXPECT(false, true));
    assert(s->dma->channel[0].terminated == EXPECT(false, true));
}

static void timing(void) {
    for (int pal = 0; pal <= 1; pal++) {
        for (int interlace = 0; interlace <= 1; interlace++) {
            snes_reset(s, true);
            s->palTiming = pal;
            s->ppu->interlace = interlace;
            s->autoJoyRead = true;
            s->input1->currentState = 1;
            s->input2->currentState = 8;
            assert(((snes_read(s, 0x213f) >> 4) & 1) == pal);
            for (int field = 0; field < 2; field++) {
                uint64_t start = s->cycles;
                while (s->frames == field) snes_runCycles(s, 2);
                unsigned lines = (pal ? 312 : 262) + (interlace && !field);
                int adjust = field ? (pal && interlace ? 4 : !pal && !interlace ? -4 : 0) : 0;
                assert(s->cycles - start == 1364 * lines + adjust);
                assert(s->portAutoRead[0] == 0x8000 && s->portAutoRead[1] == 0x1000);
            }
        }
    }
    begin();
    // Bound the timing claims: the current renderer takes one snapshot per line.
    s->ppu->cgram[0] = 31;
    ppu_write(s->ppu, 0, 15);
    snes_runCycles(s, 414);
    assert(s->hPos == 514);
    ppu_write(s->ppu, 0, 0x80);
    assert(s->ppu->fields[1].main[(8 + 4) * 256 + 255] == 0xff0000ff);
    // One sample per 32 SPC clocks. No assumption about sub-sample register timing.
    for (unsigned i = 1; i <= 32000; i++) {
        apu_spcIdle(s->apu, false);
        assert(s->apu->dsp->sampleOffset == (i + 31) / 32);
    }
}

#ifdef G12_COMPAT
static void extended(void) {
    // Test every 32 KiB ROM bank, including both ends and WRAM overlap.
    static uint8_t image[0x800000];
    for (unsigned i = 0; i < 256; i++) {
        image[i << 15] = i;
        image[(i << 15) | 0x7fff] = 255 - i;
    }
    cart_load(s->cart, 4, image, sizeof image, 0);
    begin();
    for (unsigned bank = 0; bank < 256; bank++) {
        unsigned base = bank << 16;
        unsigned index = bank ^ 0x80;
        if (bank == 0x7e || bank == 0x7f) {
            snes_write(s, base + 0xffff, 0xde);
            assert(snes_read(s, base + 0xffff) == 0xde);
            continue;
        }
        assert(snes_read(s, base + 0x8000) == index);
        assert(snes_read(s, base + 0xffff) == 255 - index);
        if (bank & 0x40) assert(snes_read(s, base) == index);
    }
}
#endif

int main(void) {
    s = snes_init();
    c = s->cpu;
    cart_load(s->cart, 1, rom, sizeof rom, 8192);
    cpu_tests();
    ports();
    dma_tests();
    timing();
#ifdef G12_COMPAT
    extended();
#endif
    snes_free(s);
    puts("PASS CPU, I/O, SRAM, DMA/HDMA, raster, PAL/NTSC and DSP cadence");
}
