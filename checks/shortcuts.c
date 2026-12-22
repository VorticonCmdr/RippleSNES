// Both native cores record every timed CPU access through interpreter.c.
// Exercise the cache with a real preceding tick, including exact landings.
#include "snes.h"
#include <assert.h>

static void position(Snes *s, unsigned line, unsigned h) {
    snes_reset(s, true);
    s->vPos = line;
    s->hPos = h - 2;
    snes_runCycles(s, 2);
    assert(s->hPos == h);
}

static void edges(Snes *s) {
    for (unsigned fast = 0; fast <= 1; ++fast) {
        unsigned n = fast ? 6 : 8;
        for (unsigned h = 520; h < 536; h += 2) {
            position(s, 12, h);
            s->autoJoyTimer = 8;
            s->fastMem = fast;
            snes_cpuRead(s, 0x808000);
            unsigned elapsed = n + (h + n >= 536 ? 40 : 0);
            assert(s->hPos == h + elapsed);
            assert(s->autoJoyTimer == (elapsed < 8 ? 8 - elapsed : 0));
        }

        // Expiring exactly at H=1104 must leave the HDMA request for the next tick.
        position(s, 12, 1104 - n);
        s->fastMem = fast;
        snes_cpuWrite(s, 0x808000, 0xa5);
        assert(s->hPos == 1104 && !s->dma->hdmaRunRequested);
        snes_cpuIdle(s, false);
        assert(s->dma->hdmaRunRequested);
        snes_cpuRead(s, 0x808000);
        assert(!s->dma->hdmaRunRequested);
    }

    // Reprogram the timer inside a cached span. Sample both IRQ edges.
    position(s, 8, 80);
    snes_cpuWrite(s, 0x4200, 0x10);
    snes_cpuWrite(s, 0x4208, 0);
    snes_cpuWrite(s, 0x4207, 28);
    assert(!s->clockEvent && s->hPos == 98);
    snes_cpuIdle(s, false);
    snes_cpuRead(s, 0x7e1000);
    assert(s->hPos == 112 && !s->inIrq);
    snes_cpuIdle(s, false);
    assert(s->inIrq && !s->irqCondition);
    assert(snes_cpuRead(s, 0x4211) & 0x80);
    assert(!s->inIrq);
    // Controller reads are 12 cycles and retain the high open-bus bits.
    snes_cpuWrite(s, 0x001000, 0xa8);
    uint64_t before = s->cycles;
    assert((snes_cpuRead(s, 0x804016) & 0xfc) == 0xa8);
    assert(s->cycles == before + 12);

    // Cross VBlank and the short NTSC / long PAL line.
    position(s, 224, 1356);
    s->nmiEnabled = s->autoJoyRead = true;
    snes_cpuRead(s, 0x7e1000);
    snes_cpuIdle(s, true);
    assert(s->inNmi && s->autoJoyTimer);
    position(s, s->palTiming ? 311 : 240, 1356);
    s->ppu->evenFrame = false;
    s->ppu->frameInterlace = s->palTiming;
    s->inVblank = true;
    snes_cpuRead(s, 0x7e1000);
    snes_cpuIdle(s, false);
    assert(s->hPos == (s->palTiming ? 2 : 10));
}

static void pages(Snes *s, unsigned mapper) {
    snes_reset(s, true);
    for (unsigned fast = 0; fast <= 1; ++fast) {
        snes_cpuWrite(s, 0x420d, fast);
        for (unsigned page = 0; page < 2048; ++page) {
            unsigned base = page << 13;
            for (unsigned edge = 0; edge <= 1; ++edge) {
                unsigned addr = base + edge * 8191;
                uint8_t value = snes_cpuRead(s, addr);
                assert(value == s->openBus);
                if (s->cart->pages[page].write) {
                    snes_cpuWrite(s, addr, value ^ 0x97);
                    assert(snes_cpuRead(s, addr) == (value ^ 0x97));
                }
            }
        }
        // Probe small SRAM masks and larger mirrors through their aliases.
        unsigned base = mapper == 1 || mapper == 4 ? 0x700000 : 0x6000;
        for (unsigned i = 0; i < 8192; i += 127) {
            snes_cpuWrite(s, base + i, i);
            snes_cpuRead(s, (base | 0x800000) + i);
        }
        snes_cpuRead(s, 0x1000000);
        snes_cpuRead(s, 0x1ffffff);
    }
}

void exercise_access(Snes *s) {
    static uint8_t rom[0x800000];
    for (unsigned i = 0; i < sizeof rom; ++i) rom[i] = i * 31 + (i >> 13) + (i >> 18);
    for (unsigned pal = 0; pal <= 1; ++pal) {
        s->palTiming = pal;
        edges(s);
    }
    s->palTiming = false;
    for (unsigned mapper = 1; mapper <= 4; ++mapper) {
        unsigned size = mapper <= 2 ? 0x400000 : sizeof rom;
        const unsigned ram[] = {0, 2048, 8192, 524288};
        for (unsigned i = 0; i < sizeof ram / sizeof *ram; ++i) {
            cart_load(s->cart, mapper, rom, size, ram[i]);
            pages(s, mapper);
        }
    }
}
