// G61. The low ROM windows and the four selectable windows use separate
// address lines. See docs/g61.md for hardware evidence and open questions.
#include "sdd1.h"
#include <string.h>

static unsigned boot_offset(const Sdd1 *d, unsigned bank, unsigned a) {
    unsigned mask = d->bank[bank & 0x80 ? 3 : 1] & 0x80 ? 31 : 63;
    return ((bank & mask) << 15) | (a & 0x7fff);
}

#ifdef SDD1_PAGES
// Each high window contains 128 whole ROM pages. Bit 7 on the odd
// selectors independently controls a low LoROM mirror. The DMA span
// guard still routes fixed high-bank transfers through the decoder.
static void map_window(Cart *c, unsigned window) {
    const Sdd1 *d = c->deviceState;
    for (unsigned i=0; i<128; ++i) {
        unsigned page = 0x600 + (window << 7) + i;
        unsigned offset = sdd1_offset(c, page << 13);
        c->pages[page].read = offset < c->romSize ? c->rom + offset : NULL;
    }
    if (!(window & 1)) return;
    unsigned first = window == 1 ? 0 : 128;
    for (unsigned bank=first; bank<first+64; ++bank)
        for (unsigned i=4; i<8; ++i)
            c->pages[(bank << 3) + i].read = c->rom + boot_offset(d, bank, i << 13);
}

static void map_all(Cart *c) {
    for (unsigned i=0; i<4; ++i) map_window(c, i);
}
#endif

static void reset(Cart *c) {
    *(Sdd1 *)c->deviceState = (Sdd1){.bank = {0, 1, 2, 3}};
#ifdef SDD1_PAGES
    map_all(c);
#endif
}

static void sync_board(Cart *c, uint64_t now) {
    // Decompression is driven by reads. No independent clock.
    (void)c;
    (void)now;
}

#ifdef SDD1_STREAM
#define SDD1_VERSION(id) (0x300 | id)
#elif defined(SDD1_DMA)
#define SDD1_VERSION(id) 2
#else
#define SDD1_VERSION(id) 1
#endif

static void state(Cart *c, StateHandler *sh) {
    sdd1_fields(c->deviceState, sh);
#ifdef SDD1_PAGES
    if (!sh->saving) map_all(c);
#endif
}

void sdd1_fields(Sdd1 *d, StateHandler *sh) {
    sh_handleBytes(sh, &d->enable, &d->armed, NULL);
    sh_handleByteArray(sh, d->bank, 4);
#ifdef SDD1_DMA
    for (unsigned i=0; i<8; ++i) {
        sh_handleInts(sh, &d->channel[i].address, NULL);
        sh_handleWords(sh, &d->channel[i].count, NULL);
    }
    sh_handleBytes(sh, &d->selected, NULL);
#ifdef SDD1_STREAM
    Sdd1Stream *s = &d->stream;
    sh_handleBytes(sh, &d->owner, NULL);
    sh_handleInts(sh, &s->next, NULL);
    sh_handleWordArray(sh, s->history, 8);
    sh_handleByteArray(sh, s->run, 8);
    sh_handleBytes(sh, &s->tail, NULL);
    sh_handleByteArray(sh, s->context, 32);
    sh_handleBytes(sh, &s->header, &s->input, &s->bits, &s->position, &s->partner, NULL);
#endif
#endif
}

// Return an offset into LakeSnes's expanded image. Uninstalled sockets
// must never turn into unchecked reads past the allocation.
unsigned sdd1_offset(const Cart *c, uint32_t address) {
    const Sdd1 *d = c->deviceState;
    unsigned page = d->bank[address >> 20 & 3] & 15;
    return (page << 20) | (address & 0xfffff);
}

static bool sram(unsigned bank, unsigned a) {
    return (bank & 0xfc) == 0x70 || (!(bank & 0x40) && (a & 0xe000) == 0x6000);
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    const Sdd1 *d = c->deviceState;
    if (bank >= 0xc0) {
        unsigned offset = sdd1_offset(c, ((unsigned)bank << 16) | a);
        return offset < c->romSize ? c->rom[offset] : c->snes->openBus;
    }
    if (c->ramSize && sram(bank, a)) return c->ram[a & 0x1fff];
    if (bank & 0x40) return c->snes->openBus;
    if (a >= 0x8000) return c->rom[boot_offset(d, bank, a)];
    if (a == 0x4800) return d->enable;
    if (a == 0x4801) return d->armed;
    if (a >= 0x4804 && a <= 0x4807) return d->bank[a & 3];
    if ((a & 0xfff0) == 0x4800) return c->rom[a];
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    Sdd1 *d = c->deviceState;
    if (c->ramSize && sram(bank, a)) c->ram[a & 0x1fff] = v;
    if (bank & 0x40) return;
    if (a == 0x4800) d->enable = v;
    if (a == 0x4801) d->armed = v;
#ifdef SDD1_PAGES
    if (a >= 0x4804 && a <= 0x4807 && d->bank[a & 3] != (v & 0x8f)) {
        d->bank[a & 3] = v & 0x8f;
        map_window(c, a & 3);
    }
#else
    if (a >= 0x4804 && a <= 0x4807) d->bank[a & 3] = v & 0x8f;
#endif
}

const CartDevice *sdd1_board(const uint8_t *h, unsigned offset, unsigned length) {
    if (offset != 0x7fc0 || h[0x15] != 0x32 || h[0x3d] < 0x80 ||
        (h[0x1c] ^ h[0x1e]) != 255 || (h[0x1d] ^ h[0x1f]) != 255) return NULL;
#define BOARD(id, ram) { .mapper = 9, .model = id, .version = SDD1_VERSION(id), .bytes = sizeof(Sdd1), \
    .ramBytes = ram, .battery = (ram != 0), .reset = reset, .sync = sync_board, \
    .read = read_board, .write = write_board, .state = state }
    static const CartDevice small = BOARD(1, 0), large = BOARD(2, 8192);
#undef BOARD
    if (h[0x16] == 0x43 && h[0x17] == 12 && !h[0x18] && length == 0x400000) return &small;
    if (h[0x16] == 0x45 && h[0x17] == 13 && h[0x18] == 3 && length == 0x600000) return &large;
    return NULL;
}

bool sdd1_duplicate(const uint8_t *rom, unsigned length) {
    const uint8_t *a = rom + 0x7fc0, *b = rom + 0xffc0;
    if (!sdd1_board(a, 0x7fc0, length) || memcmp(a, b, 28) || memcmp(a + 32, b + 32, 32))
        return false;
    if (!memcmp(a + 28, b + 28, 4)) return true;
    unsigned sum = 0;
    for (unsigned i = 0; i < length; ++i) sum += rom[i];
    if (length == 0x600000)
        for (unsigned i = 0x400000; i < length; ++i) sum += rom[i];
    return (sum & 65535) == (a[30] | a[31] << 8);
}
