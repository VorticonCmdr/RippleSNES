// SHVC-2E3M-01. The selectors are stored in the same battery RAM as
// the two sprite tables. Derive their values on access, including after
// a battery import. Nothing runs independently of the SNES bus.
#include "obc1.h"
#include <stddef.h>

static void reset(Cart *c) { (void)c; }
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static void state(Cart *c, StateHandler *sh) { (void)c; (void)sh; }

static bool window(unsigned bank, unsigned a) {
    return (a & 0x6000) == 0x6000 &&
        ((bank < 0x40 && a < 0x8000) || (bank & 0x7e) == 0x70);
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    unsigned b=bank & 127;
    if (b < 0x40 && a >= 0x8000)
        return c->rom[(b << 15) | (a & 0x7fff)];
    if (!window(b,a)) return c->snes->openBus;
    return c->ram[a & 0x1fff];
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if (!window(bank & 127,a)) return;
    c->ram[a & 0x1fff]=v;
}

const CartDevice *obc1_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=13, .model=1, .version=1, .bytes=1, .ramBytes=8192, .battery=true,
        .reset=reset, .sync=sync_board, .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x200000 || h[21] != 0x30 || h[22] != 0x25 ||
        h[23] != 11 || h[24] != 3 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
