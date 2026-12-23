// Isolated mapper 17. The high halves carry ROM even in the DSP banks.
#include "st011.h"
#include <stddef.h>

typedef struct {
    uint8_t status;
} St011;

// Probe only. Capture the first shared RAM and port transactions independently.
static uint32_t first[4];
const uint32_t *st011_trace(void) { return first; }

static void reset(Cart *c) {
    *(St011 *)c->deviceState = (St011){0};
    for (unsigned i = 0; i < 4; i++) first[i] = 0;
    cart_schedule(c, UINT64_MAX);
}

static void sync_board(Cart *c, uint64_t now) {
    (void)c;
    (void)now;
}

static void state(Cart *c, StateHandler *sh) {
    St011 *d = c->deviceState;
    sh_handleBytes(sh, &d->status, NULL);
}

static bool port(uint8_t bank, uint16_t a) {
    return (bank & 0x78) == 0x60 && a < 0x4000;
}

static void observe(uint8_t bank, uint16_t a, bool write, uint8_t v) {
    unsigned i = port(bank, a) ? 0 : 2;
    if (!first[i]) {
        first[i] = (unsigned)bank << 16 | a;
        first[i+1] = (unsigned)write << 8 | v;
    }
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (a >= 0x8000) return c->rom[((bank & 15) << 15) | (a & 0x7fff)];
    uint8_t v;
    if (port(bank, a)) v = 0;
    else if ((bank & 0x78) == 0x68) v = c->ram[a & 4095];
    else return c->snes->openBus;
    observe(bank, a, false, v);
    return v;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if ((bank & 0x78) == 0x68 && a < 0x8000) c->ram[a & 4095] = v;
    else if (!port(bank, a)) return;
    observe(bank, a, true, v);
}

const CartDevice *st011_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=17, .model=1, .version=ST011_STAGE, .bytes=sizeof(St011),
        .ramBytes=4096, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x80000 || h[21] != 0x30 || h[22] != 0xf6 ||
        h[23] != 9 || h[24] != 0 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
