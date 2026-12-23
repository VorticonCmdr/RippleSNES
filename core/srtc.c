// Sharp S-RTC on SHVC-LJ3R-01. The loader expands the last MiB to four
// copies. Never infer the original cartridge size from the expanded copy.
#include "srtc.h"
#include <stddef.h>

static void reset(Cart *c) { (void)c; }
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static void state(Cart *c, StateHandler *sh) { (void)c; (void)sh; }

static bool ram(unsigned bank, unsigned a) {
    return (bank & 0x60) == 0x20 && a >= 0x6000 && a < 0x8000;
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (bank != 0x7e && bank != 0x7f) {
        if ((bank & 0x40) || a >= 0x8000) {
            unsigned base = bank & 0x80 ? 0 : 0x400000;
            return c->rom[base + ((bank & 63) << 16) + a];
        }
        if (ram(bank,a)) return c->ram[a & 8191];
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if (ram(bank,a)) c->ram[a & 8191] = v;
}

const CartDevice *srtc_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=11, .model=1, .version=1, .bytes=1, .ramBytes=8192, .battery=true,
        .reset=reset, .sync=sync_board, .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x40ffc0 || length != 0x500000 || h[21] != 0x35 || h[22] != 0x55 ||
        h[23] != 13 || h[24] != 3 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
