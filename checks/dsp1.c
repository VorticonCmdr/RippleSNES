// G35. Exercise the normal CPU bus without debug exports in the Wasm modules.
#include "dsp1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static Snes *board(unsigned model, bool battery) {
    unsigned size = model == DSP1_LO_LARGE ? 11 : 10;
    bool hi = model == DSP1_HI;
    unsigned length = 1024u << size;
    uint8_t *rom = calloc(1, length);
    for (unsigned i = 0; i < length; i += 0x8000) rom[i + 0x1234] = i >> 15;
    uint8_t *h = rom + (hi ? 0xffc0 : 0x7fc0);
    h[0x15] = hi ? 0x31 : battery ? 0x30 : 0x20;
    h[0x16] = battery ? 5 : 3;
    h[0x17] = size;
    h[0x18] = battery ? (hi ? 1 : 3) : 0;
    h[0x1c] = h[0x1d] = 0xff;
    h[0x3d] = 0x80;
    rom[hi ? 0x8000 : 0] = 0x78;
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, length) && s->cart->type == 6);
    assert(s->cart->device->model == model && s->cart->device->battery == battery);
    free(rom);
#ifdef DSP1_ROM_PAGES
    // Enumerate all 2,048 pages. Only WRAM and ROM can be direct.
    for (unsigned i = 0; i < 2048; ++i) {
        unsigned bank = i >> 3, b = bank & 127, a = (i & 7) << 13;
        const BusPage *page = &s->cart->pages[i];
        if (bank == 126 || bank == 127 || (b < 64 && a == 0)) {
            assert(page->read && page->read == page->write);
            continue;
        }
        bool mapped = hi ? (b >= 64 || a >= 32768)
                         : (a >= 32768 && (model == DSP1_LO_LARGE || b < 32));
        assert(!page->write && !!page->read == mapped);
        if (!mapped) continue;
        unsigned linear = hi ? (bank << 16) | a : (bank << 15) | (a & 32767);
        assert(page->read == s->cart->rom + linear % length && page->mask == 8191);
        assert(page->cycles[0] == 8 && page->cycles[1] == (bank >= 128 ? 6 : 8));
        for (unsigned j = 0; j <= 8191; j += 8191)
            assert(page->read[j] == s->cart->device->read(s->cart, bank, a + j));
    }
#endif
    return s;
}

static unsigned read_bus(Snes *s, unsigned address) {
    s->openBus = 0x57;
    return snes_cpuRead(s, address);
}

static void ports(Snes *s, unsigned data, unsigned status, unsigned last) {
    assert(read_bus(s, data) == 0x80 && read_bus(s, status - 1) == 0x80);
    assert(read_bus(s, status) == 0x84 && read_bus(s, last) == 0x84);
    snes_cpuWrite(s, status, 0x55);
    snes_cpuWrite(s, data, 0x80);
    assert(read_bus(s, last | 0x800000) == 0x84);
    snes_cpuWrite(s, (status - 1) | 0x800000, 0x28);
    snes_cpuWrite(s, data, 0x33);
#ifdef DSP1_PROTOCOL
    // The premature write occurs 8 clocks into the 6 DSP-clock decode.
    snes_runCycles(s, 12);
    assert(read_bus(s, status) == 0x80 && read_bus(s, data) == 0x28);
    assert(read_bus(s, status) == 0x90);
#else
    assert(read_bus(s, status) == 4 && read_bus(s, data) == 0x28);
#endif
    assert(!s->cart->irq && s->cartEvent == UINT64_MAX);
    snes_reset(s, true);
    assert(read_bus(s, status) == 0x84 && read_bus(s, data) == 0x80);
}

static void maps(void) {
    Snes *s = board(DSP1_LO_SMALL, false);
    assert(read_bus(s, 0x9f9234) == 31 && read_bus(s, 0x209234) == 0x57);
    assert(read_bus(s, 0x2fffff) == 0x57 && read_bus(s, 0x308000) == 0x80);
    assert(read_bus(s, 0xbf8000) == 0x80 && read_bus(s, 0x408000) == 0x57);
    ports(s, 0x308000, 0x30c000, 0x3fffff);
    snes_free(s);

    s = board(DSP1_LO_LARGE, true);
    assert(read_bus(s, 0x5fffff) == 0 && read_bus(s, 0x5f7fff) == 0x57);
    assert(read_bus(s, 0xef9234) == 47 && read_bus(s, 0xef0000) == 0x80);
    assert(read_bus(s, 0x3f9234) == 63 && read_bus(s, 0x609234) == 32);
    snes_cpuWrite(s, 0x701fff, 0xa5);
    snes_cpuWrite(s, 0x7e1fff, 0x25);
    assert(read_bus(s, 0xff7fff) == 0xa5 && read_bus(s, 0x7e1fff) == 0x25);
    ports(s, 0x600000, 0x604000, 0x6f7fff);
    assert(read_bus(s, 0xf01fff) == 0xa5);
    snes_free(s);

    for (int saved = 0; saved < 2; ++saved) {
        s = board(DSP1_HI, saved);
        assert(read_bus(s, 0x009234) == 1 && read_bus(s, 0x1f9234) == 31);
        assert(read_bus(s, 0xc11234) == 2 && read_bus(s, 0x411234) == 2);
        snes_cpuWrite(s, 0x819234, 0x51);
        assert(read_bus(s, 0xc19234) == 3 && read_bus(s, 0x9f6000) == 0x80);
        snes_cpuWrite(s, 0x2067ff, 0x29);
        assert(read_bus(s, 0xbf7fff) == (saved ? 0x29 : 0x57));
        ports(s, 0x006000, 0x007000, 0x1f7fff);
        assert(read_bus(s, 0xa06fff) == (saved ? 0x29 : 0x57));
        snes_free(s);
    }
    puts("PASS DSP-1 ROM, SRAM, open bus, WRAM, mirrors, port boundaries and reset");
}

// Exercise G34's quiet-span path with a different device callback. This is
// a synthetic deadline, independent of the DSP command timing.
static unsigned events;
static void test_sync(Cart *c, uint64_t now) {
    assert(c->type == 6 && c->snes->cartEvent == UINT64_MAX && now == 72);
    ++events;
}

static void dispatch(void) {
    Snes *s = board(DSP1_HI, true);
    CartDevice timed = *s->cart->device;
    timed.sync = test_sync;
    s->cart->device = &timed;
    snes_runCycles(s, 64);
    cart_schedule(s->cart, 68);
    snes_runCycles(s, 8);
    assert(events == 1 && s->cartEvent == UINT64_MAX);
    snes_free(s);
    puts("PASS quiet spans dispatch scheduled work to the installed device");
#ifdef DSP1_ROM_PAGES
    for (unsigned fast = 0; fast < 2; ++fast) {
        s = board(DSP1_HI, true);
        s->fastMem = fast;
        snes_runCycles(s, 64);
        // Force a decode deadline within the next direct ROM fetch.
        Dsp1 *d = s->cart->deviceState;
        d->stage = DSP1_DECODE;
        cart_schedule(s->cart, 68);
        snes_runCycles(s, 2);
        assert(s->clockEvent >= 74);
        assert(read_bus(s, 0xc11234) == 2 && s->openBus == 2);
        assert(s->cycles == (fast ? 72 : 74));
        assert(s->cartEvent == UINT64_MAX && d->stage == DSP1_INPUT);
        snes_free(s);
    }
    puts("PASS DSP-1 mapped ROM mirrors, write protection and 6/8-clock reads across deadlines");
#endif
}

// Wrap just the native test instance to identify the first data write.
static const CartDevice *original;
static unsigned first, firstCommand, polls, idle, frame;
#ifdef DSP1_PROTOCOL
static unsigned accepted, early;
#endif
#ifdef DSP1_PROJECTION
static unsigned issued[64], rows, stops, returned, premature, discarded;
static void trace_data(const Dsp1 *d, bool write, uint8_t byte) {
    if (write && d->stage == DSP1_IDLE && byte < 64) ++issued[byte];
    if (d->stage == DSP1_OUTPUT && d->high) {
        if (d->command == 2 && d->index == 3 && !write) ++returned;
        if (d->command == 10 && d->index == 3) {
            if (write && byte == 0x80 && !(d->dr & 255)) ++stops;
            if (write && byte == 0x80 && (d->dr & 255) == 0x80) ++discarded;
            if (!write) ++rows;
        }
    }
    if (!(dsp1_status(d) & 0x80)) ++premature;
}
#endif
static uint8_t trace_read(Cart *c, uint8_t bank, uint16_t a) {
    if ((bank & 0x7f) < 0x20 && a >= 0x7000 && a < 0x8000 && !first) ++polls;
#ifdef DSP1_PROJECTION
    if ((bank & 0x7f) < 0x20 && a >= 0x6000 && a < 0x7000)
        trace_data(c->deviceState, false, 0);
#endif
    return original->read(c, bank, a);
}
static void trace_write(Cart *c, uint8_t bank, uint16_t a, uint8_t value) {
    bool data = (bank & 0x7f) < 0x20 && a >= 0x6000 && a < 0x7000;
#ifdef DSP1_PROTOCOL
    if (data && first && accepted < 14) {
        const Dsp1 *d = c->deviceState;
        if (d->stage == DSP1_INPUT) ++accepted;
        else ++early;
    }
#endif
    if (data && !first) {
        unsigned address = ((unsigned)bank << 16) | a;
        if (value == 0x80) {
            if (!idle++) printf("Idle write at $%06X, frame %u\n", address, frame);
        } else {
            first = address;
            firstCommand = value;
        }
    }
#ifdef DSP1_PROJECTION
    if (data) trace_data(c->deviceState, true, value);
#endif
    original->write(c, bank, a, value);
}

static void probe(const char *path) {
    FILE *f = fopen(path, "rb");
    assert(f);
    uint8_t *rom = malloc(0x80200);
    size_t n = fread(rom, 1, 0x80200, f);
    assert((n == 0x80000 || n == 0x80200) && fgetc(f) == EOF && !ferror(f));
    fclose(f);
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom + n - 0x80000, 0x80000));
    free(rom);
    assert(s->cart->type == 6 && s->cart->device->model == DSP1_HI);
    assert(!s->palTiming && s->cart->ramSize == 2048);
    original = s->cart->device;
    CartDevice traced = *original;
    traced.read = trace_read;
    traced.write = trace_write;
    s->cart->device = &traced;
    frame = 0;
    while (!first && frame < 600) {
        ++frame;
        snes_runFrame(s);
    }
    const Dsp1 *d = s->cart->deviceState;
    assert(first == 0x006000 && firstCommand == 2 && frame == 87 && polls == 0 && idle == 128);
#ifdef DSP1_PROTOCOL
    printf("Projection request received %u parameter bytes with %u early writes\n", accepted, early);
    assert(accepted == 14 && !early);
#ifdef DSP1_PROJECTION
    assert(issued[2]);
#else
    assert(d->command == 2 && d->index == 7 && d->stage == DSP1_UNIMPLEMENTED);
#endif
#else
    assert(d->pending && d->command == 0x02);
#endif
    printf("First command $%02X at $%06X, frame %u, %u prior status reads and %u idle writes\n",
           firstCommand, first, frame, polls, idle);
#ifdef DSP1_PROJECTION
    while (frame < 600) {
        ++frame;
        snes_runFrame(s);
        assert(d->stage != DSP1_UNIMPLEMENTED && d->stage != DSP1_FROZEN);
    }
    printf("Through frame %u, %u camera results, %u streams, %u complete rows, "
           "%u stops, %u discarded D words and %u premature accesses\n",
           frame, returned, issued[10], rows, stops, discarded, premature);
    assert(returned == 129 && issued[2] == returned && issued[10] == 129);
    assert(rows == 12400 && stops == 128 && discarded == 1 && !premature);
#ifdef DSP1_SYNC_ROW
    assert(d->configured && d->stage == DSP1_IDLE);
#else
    // The last $8080 write differs from the documented $8000 terminator.
    assert(d->configured && d->stage == DSP1_OUTPUT && d->command == 10 && d->index == 0);
#endif
#endif
    snes_free(s);
}

int main(int argc, char **argv) {
#ifdef DSP1_PROTOCOL
    extern void protocol_tests(Snes *s, bool trace);
    Snes *s = board(DSP1_HI, true);
#ifdef DSP1_MATH
    if (argc == 2 && !strcmp(argv[1], "--vectors")) {
        extern void math_vectors(Snes *s);
        math_vectors(s);
        snes_free(s);
        return 0;
    }
#endif
    bool trace = argc == 2 && !strcmp(argv[1], "--trace");
    protocol_tests(s, trace);
    snes_free(s);
    if (trace) return 0;
#endif
    maps();
    dispatch();
    if (argc == 2) probe(argv[1]);
    return 0;
}
