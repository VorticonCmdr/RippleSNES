// Experimental DSP-1 cartridge decoder. See docs/g35.md for map sources.
#include "dsp1.h"
#include <stddef.h>

enum Window { OPEN, ROM, SRAM, DATA, STATUS };

static enum Window window(const Cart *c, uint8_t bank, uint16_t a) {
    if (bank == 0x7e || bank == 0x7f) return OPEN; // owned by console WRAM
    unsigned b = bank & 0x7f;
    switch (c->device->model) {
        case DSP1_HI:
            if (b >= 0x40 || a >= 0x8000) return ROM;
            if (a < 0x6000) return OPEN;
            if (b < 0x20) return a < 0x7000 ? DATA : STATUS;
            return c->ramSize ? SRAM : OPEN;
        case DSP1_LO_SMALL:
            if (a < 0x8000) return OPEN;
            if (b < 0x20) return ROM;
            if (b >= 0x30 && b < 0x40) return a < 0xc000 ? DATA : STATUS;
            return OPEN;
        case DSP1_LO_LARGE:
            if (a >= 0x8000) return ROM;
            if (b >= 0x70) return SRAM;
            if (b >= 0x60) return a < 0x4000 ? DATA : STATUS;
            return OPEN;
    }
    return OPEN;
}

#ifndef DSP1_PROTOCOL
static void dsp1_reset(Cart *c) {
    *(Dsp1 *)c->deviceState = (Dsp1){0};
}

static void dsp1_sync(Cart *c, uint64_t now) {
    // G35 stops on the first command. No completion or IRQ is scheduled.
    (void)c;
    (void)now;
}

static void dsp1_state(Cart *c, StateHandler *sh) {
    Dsp1 *d = c->deviceState;
    sh_handleBytes(sh, &d->command, NULL);
    sh_handleBools(sh, &d->pending, NULL);
}

static uint8_t dsp1_status(const Dsp1 *d) {
    return d->pending ? 0x04 : 0x84;
}

static uint8_t dsp1_transfer(Cart *c, bool write, uint8_t value) {
    Dsp1 *d = c->deviceState;
    if (write && !d->pending && value != 0x80) {
        d->command = value;
        d->pending = true;
    }
    return d->pending ? d->command : 0x80;
}

#define DSP1_VERSION 1
#elif defined(DSP1_SYNC_ROW)
#define DSP1_VERSION 6
#elif defined(DSP1_PROJECTION)
#define DSP1_VERSION 5
#elif defined(DSP1_TRANSFORMS)
#define DSP1_VERSION 4
#elif defined(DSP1_MATH)
#define DSP1_VERSION 3
#else
#define DSP1_VERSION 2
#endif

#ifdef DSP1_ROM_PAGES
static unsigned rom_offset(const Cart *c, uint8_t bank, uint16_t a) {
    unsigned index = c->device->model == DSP1_HI
        ? ((unsigned)bank << 16) | a
        : ((unsigned)bank << 15) | (a & 0x7fff);
    return index & (c->romSize - 1);
}

// All ROM boundaries and mirror periods in these three layouts are
// multiples of the 8 KiB page size. No DSP command remaps the ROM.
uint8_t *dsp1_rom_page(const Cart *c, uint8_t bank, uint16_t base) {
    if (window(c, bank, base) != ROM) return NULL;
    return c->rom + rom_offset(c, bank, base);
}
#endif

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    switch (window(c, bank, a)) {
#ifdef DSP1_ROM_PAGES
        case ROM:
            return c->rom[rom_offset(c, bank, a)];
#else
        // Preserve the original decoder for byte-identical G35–G41 controls.
        case ROM: {
            unsigned index = c->device->model == DSP1_HI
                ? ((unsigned)bank << 16) | a
                : ((unsigned)bank << 15) | (a & 0x7fff);
            return c->rom[index & (c->romSize - 1)];
        }
#endif
        case SRAM:
            // Supported SRAM chips fit in one window and repeat in each bank.
            return c->ram[a & (c->ramSize - 1)];
        case STATUS:
            return dsp1_status(c->deviceState);
        case DATA:
            return dsp1_transfer(c, false, 0);
        default:
            return c->snes->openBus;
    }
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t value) {
    switch (window(c, bank, a)) {
        case SRAM:
            c->ram[a & (c->ramSize - 1)] = value;
            break;
        case DATA:
            dsp1_transfer(c, true, value);
            break;
        default:
            break;
    }
}

const CartDevice *dsp1_board(const uint8_t *h, unsigned offset, unsigned length) {
#define BOARD(layout, kib) { .mapper = 6, .model = layout, .version = DSP1_VERSION, \
    .bytes = sizeof(Dsp1), .ramBytes = (kib) * 1024, .battery = (kib) != 0, \
    .reset = dsp1_reset, .sync = dsp1_sync, .read = read_board, \
    .write = write_board, .state = dsp1_state }
    static const CartDevice small = BOARD(DSP1_LO_SMALL, 0), large = BOARD(DSP1_LO_LARGE, 8);
    static const CartDevice hi = BOARD(DSP1_HI, 0), hi2 = BOARD(DSP1_HI, 2);
#undef BOARD
    unsigned mode = h[0x15], type = h[0x16], size = h[0x17], ram = h[0x18];
    if (size < 9 || size > 12 || length != (1024u << size)) return NULL;
    if ((h[0x1c] ^ h[0x1e]) != 0xff || (h[0x1d] ^ h[0x1f]) != 0xff) return NULL;
    if (offset == 0xffc0 && (mode == 0x21 || mode == 0x31)) {
        if (type == 3 && !ram) return &hi;
        if (type == 5 && ram == 1) return &hi2;
    }
    if (offset == 0x7fc0) {
        // Exclude the common DSP-2 ($20/$05), DSP-3 ($30/$05 maker
        // $b2) and DSP-4 ($30/$03) signatures. No title-based overrides.
        if (mode == 0x20 && type == 3 && size <= 10 && !ram) return &small;
        if (mode == 0x30 && type == 5 && size == 11 && ram == 3 && h[0x1a] != 0xb2)
            return &large;
    }
    return NULL;
}
