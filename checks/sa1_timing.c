#include "sa1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool batch = true;
bool clock_candidate(const Snes *s) { (void)s; return batch; }

typedef struct {
    uint64_t at;
    unsigned kind, address, value;
} Event;
static Event events[1024];
static uint64_t count, last;

void sa1_trace(Cart *c, uint64_t at, unsigned kind, uint32_t address, uint8_t value) {
    assert(at > last && at <= c->snes->cycles);
    if (count < 1024) events[count] = (Event){at, kind, address, value};
    last = at;
    ++count;
}

static Sa1 *start(Snes *s, unsigned entry, const uint8_t *code, size_t n) {
    snes_reset(s, true);
    count = last = 0;
    Sa1 *d = s->cart->deviceState;
    memset(s->cart->ram, 0, s->cart->ramSize);
    if (entry >= 0x8000) memcpy(s->cart->rom + entry - 0x8000, code, n);
    else if (entry >= 0x6000) memcpy(s->cart->ram + entry - 0x6000, code, n);
    else memcpy(d->iram + entry, code, n);
    snes_write(s, 0x2229, 255);
    snes_write(s, 0x2226, 128);
    d->ciwp = 255;
    snes_write(s, 0x2203, entry);
    snes_write(s, 0x2204, entry >> 8);
    snes_write(s, 0x2200, 0);
    snes_runCycles(s, 14);
    assert(d->cpu.pc == entry && count == 7 && last == 14);
    return d;
}

static void collisions(Snes *s) {
    const uint8_t load[] = {0xad, 0, 0x30, 0xdb};
    Sa1 *d = start(s, 0x200, load, sizeof load);
    // Operand fetch loses the last I-RAM slot. The subsequent read sees
    // the host's new byte. With a one-slot head start it sees the old one.
    snes_cpuWrite(s, 0x3000, 0x71);
    assert(count == 9 && last == 18);
    snes_runCycles(s, 4);
    assert(d->cpu.a == 0x71 && last == 24);
    start(s, 0x200, load, sizeof load);
    snes_runCycles(s, 4);
    snes_cpuWrite(s, 0x3000, 0xa2);
    assert(last == 22 && !d->cpu.a && d->iram[0] == 0xa2);
    const uint8_t store[] = {0x8d, 0, 0x30, 0xdb};
    start(s, 0x200, store, sizeof store);
    d->cpu.a = 0x52;
    snes_runCycles(s, 2);
    assert(!snes_cpuRead(s, 0x3000));
    snes_runCycles(s, 2);
    assert(d->iram[0] == 0x52);
    start(s, 0x200, store, sizeof store);
    d->cpu.a = 0x35;
    snes_runCycles(s, 4);
    assert(snes_cpuRead(s, 0x3000) == 0x35);

    const uint8_t stream[] = {0xa9,1,0xa9,2,0xa9,3,0xdb};
    start(s, 0x6000, stream, sizeof stream);
    snes_cpuRead(s, 0x400000);
    assert(count == 8 && last == 18);
    snes_cpuRead(s, 0x7e0000);
    assert(count == 10 && last == 30);
    start(s, 0x9000, stream, sizeof stream);
    snes_cpuRead(s, 0x008000);
    assert(count == 9 && last == 18);
    s->fastMem = true;
    snes_cpuRead(s, 0xc00000);
    assert(count == 9 && s->cycles == 28);
    snes_runCycles(s, 4);
    assert(count == 11 && last == 32);
    start(s, 0x9001, stream, sizeof stream);
    snes_runCycles(s, 2);
    assert(count == 7 && d->timing.half);
    snes_runCycles(s, 2);
    assert(count == 8 && last == 18);
    puts("PASS host and SA-1 read/write order, slow and fast ROM, odd fetches and BW-RAM");
}

static void transfers(Snes *s) {
    uint8_t stream[1024];
    memset(stream, 0xa9, sizeof stream); // immediate loads, one I-RAM byte per slot
    for (unsigned mode = 0; mode < 4; ++mode) {
        Sa1 *d = start(s, 0x200, stream, sizeof stream);
        snes_runCycles(s, 18); // past H=16
        unsigned indirect = mode == 3;
        snes_write(s, 0x4300, mode == 1 ? 128 : indirect ? 64 : 0);
        snes_write(s, 0x4301, 0x80);
        snes_write(s, 0x4302, 0);
        snes_write(s, 0x4303, 0x30);
        snes_write(s, 0x4304, 0);
        snes_write(s, 0x4305, 8);
        snes_write(s, 0x4306, 0);
        snes_write(s, 0x4307, 0);
        if (mode < 2) {
            d->iram[0] = 0x55;
            s->ram[0] = 0x99;
            snes_write(s, 0x420b, 1);
            snes_cpuIdle(s, false);
            snes_cpuIdle(s, false);
            assert(s->ram[0] == d->iram[0] && s->ram[0] == (mode ? 0x99 : 0x55));
            assert(count + 8 == s->cycles / 2);
        } else {
            d->iram[0] = 2;
            d->iram[1] = 0x20;
            d->iram[2] = 0x30;
            d->iram[32] = 0x51;
            snes_write(s, 0x420c, 1);
            s->dma->hdmaInitRequested = true;
            snes_cpuIdle(s, false);
            assert(count + 1 + 2 * indirect == s->cycles / 2);
            s->dma->hdmaRunRequested = true;
            snes_cpuIdle(s, false);
            assert(s->ram[0] == (indirect ? 0x51 : 0x20));
            assert(count + 3 + 2 * indirect == s->cycles / 2);
        }
    }
    start(s, 0x200, stream, sizeof stream);
    snes_runCycles(s, 520);
    assert(s->hPos == 534 && count == 267);
    s->fastMem = true;
    snes_cpuRead(s, 0x808000);
    assert(s->hPos == 580 && count == 287);
    puts("PASS concurrent DMA both ways, HDMA tables and data, FastROM across refresh");
}

static void partial(Snes *s) {
    // Native mode, sixteen-bit accumulator. Stop between the two writes.
    const uint8_t store[] = {0x18,0xfb,0xc2,0x20,0xa9,0x34,0x12,0x8d,0,0x30,0xdb};
    Sa1 *d = start(s, 0x200, store, sizeof store);
    for (unsigned i = 0; i < 32 && !d->iram[0]; ++i) snes_runCycles(s, 2);
    assert(d->iram[0] == 0x34 && !d->iram[1] && d->timing.used == 4);
    snes_write(s, 0x2200, 0x40);
    snes_cpuWrite(s, 0x3000, 0x96);
    assert(s->cartEvent == UINT64_MAX && !d->iram[1]);
    int size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    for (unsigned i = 0; i < 2; ++i) {
        if (i) assert(snes_loadState(s, state, size));
        count = last = 0;
        snes_runCycles(s, 24);
        assert(!count && !d->iram[1]);
        snes_write(s, 0x2200, 0);
        snes_runCycles(s, 2);
        assert(count == 1 && events[0].kind == SA1_WRITE && events[0].address == 0x3001);
        assert(d->iram[0] == 0x96 && d->iram[1] == 0x12);
        snes_runCycles(s, 12);
        assert(d->cpu.stopped && s->cartEvent == UINT64_MAX);
        snes_write(s, 0x2200, 0);
        assert(s->cartEvent == UINT64_MAX);
    }
    const uint8_t load[] = {0xad, 0, 0x60, 0xcb};
    start(s, 0x200, load, sizeof load);
    snes_runCycles(s, 8);
    assert(d->timing.half && d->timing.used == 3);
    snes_write(s, 0x400000, 0x7a);
    assert(snes_saveState(s, state) == size);
    for (unsigned i = 0; i < 2; ++i) {
        if (i) assert(snes_loadState(s, state, size));
        count = last = 0;
        snes_runCycles(s, 2);
        assert(d->cpu.a == 0x7a && count == 1 && last == 24);
        snes_runCycles(s, 12);
        assert(d->cpu.waiting && s->cartEvent == UINT64_MAX);
    }
    free(state);
    snes_write(s, 0x2200, 0x20);
    snes_write(s, 0x2200, 0);
    snes_runCycles(s, 2);
    assert(d->timing.used == 1);
    snes_write(s, 0x2200, 0x20);
    assert(!d->timing.used && s->cartEvent == UINT64_MAX);
    puts("PASS restore inside a store and a BW-RAM read, external wait, WAI, STP and reset");
}

static void compare(Snes *s) {
    const uint8_t loop[] = {0xad,0,0x60,0x1a,0x8d,0,0x60,0x85,0,0x80,0xf5};
    Event original[1024];
    unsigned n = 0;
    for (unsigned run = 0; run < 2; ++run) {
        batch = run;
        Sa1 *d = start(s, 0x9101, loop, sizeof loop);
        d->cbwe = 0x80;
        s->fastMem = true;
        for (unsigned i = 0; i < 24; ++i) {
            snes_runCycles(s, 2 + i % 9 * 2);
            snes_cpuRead(s, 0x8000);
            snes_cpuWrite(s, 0x400000, i + 1);
            snes_cpuRead(s, 0x3000);
            snes_cpuRead(s, 0xc00000);
        }
        assert(count < 1024 && count > 200 && d->iram[0]);
        if (!run) {
            n = count;
            memcpy(original, events, n * sizeof(Event));
        } else {
            assert(count == n);
            for (unsigned i = 0; i < n; ++i) {
                Event a = events[i], b = original[i];
                assert(a.at == b.at && a.kind == b.kind && a.address == b.address && a.value == b.value);
            }
        }
    }
    printf("PASS identical single-tick and batched traces across %u SA-1 accesses\n", n);
}

static void drift(Snes *s, bool pal) {
    const uint8_t branch[] = {0x80,0xfe};
    s->palTiming = pal;
    s->cart->rom[0] = 0xcb; // host WAI, no interrupts enabled
    s->cart->rom[0x7ffc] = 0;
    s->cart->rom[0x7ffd] = 0x80;
    uint64_t ticks[120];
    for (unsigned run = 0; run < 2; ++run) {
        batch = run;
        Sa1 *d = start(s, 0x200, branch, sizeof branch);
        for (unsigned i = 0; i < 120; ++i) {
            snes_runFrame(s);
            assert(s->cpu->waiting && count * 2 == s->cycles && last == s->cycles);
            assert(d->timing.next == last + 2 && d->cpu.pc == 0x200);
            if (!run) ticks[i] = count;
            else assert(count == ticks[i]);
        }
    }
    printf("PASS %s 120 frames, %llu slots, no drift\n", pal ? "PAL" : "NTSC", (unsigned long long)count);
}

#ifdef SA1_IRQ
#include "sa1_irq_tests.h"
#endif

#ifdef SA1_MATH
#include "sa1_math_tests.h"
#endif

#ifdef SA1_DMA
#include "sa1_dma_tests.h"
#endif

#ifdef SA1_CHARS
#include "sa1_char_tests.h"
#endif

void check_sa1_timing(Snes *s) {
    collisions(s);
    transfers(s);
    partial(s);
    compare(s);
#ifdef SA1_IRQ
    check_irq(s);
#endif
#ifdef SA1_MATH
    check_math(s);
#endif
#ifdef SA1_DMA
    check_dma(s);
#endif
#ifdef SA1_CHARS
    check_chars(s);
#endif
    drift(s, false);
    drift(s, true);
}
