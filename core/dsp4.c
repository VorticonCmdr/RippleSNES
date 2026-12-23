// SHVC-1B0N. FastROM with two byte-wide ports, no external RAM.
#include "dsp4.h"
#include <stddef.h>
#include <string.h>

#if DSP4_STAGE == 106 || DSP4_STAGE == 112
#include "../checks/league-trace.h"
LeagueTrace *dsp4_trace(void) { return &league; }
#define SAMPLE(op,v) league_sample(op,v)
#else
#define SAMPLE(op,v) (v)
#endif

#if DSP4_STAGE == 106
typedef struct { uint8_t bytes[2], used; } Dsp4;
static void state(Cart *c, StateHandler *sh) {
    Dsp4 *d = c->deviceState;
    sh_handleBytes(sh, d->bytes, d->bytes+1, &d->used, NULL);
}
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static uint8_t status(Cart *c) { return ((Dsp4 *)c->deviceState)->used < 2 ? 128 : 0; }
static uint8_t take(Cart *c) { (void)c; return 255; }
static void put(Cart *c, uint8_t value) {
    Dsp4 *d = c->deviceState;
    if (d->used < 2) d->bytes[d->used++] = value;
}
#else
#include "dsp4_protocol.h"
#if DSP4_STAGE >= 113
#include "dsp4_state.h"
#endif
#endif

static void reset(Cart *c) {
    memset(c->deviceState, 0, sizeof(Dsp4));
    cart_schedule(c, UINT64_MAX);
#if DSP4_STAGE == 106 || DSP4_STAGE == 112
    memset(&league,0,32);
#endif
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    unsigned b = bank & 127;
    if (a >= 0x8000) {
        if (b < 32) return c->rom[(b << 15) | (a & 32767)];
        if ((b & 0x70) == 0x30) {
            if (a >= 0xc000) return SAMPLE(2,status(c));
            return SAMPLE(0,take(c));
        }
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if ((bank & 0x70) != 0x30 || a < 0x8000 || a >= 0xc000) return;
#if DSP4_STAGE == 106
    Dsp4 *d = c->deviceState;
    if (d->used < 2) league.reserved[d->used] = ((unsigned)bank << 16) | a;
    league_sample(1,v);
#endif
    put(c,v);
}

const CartDevice *dsp4_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=15, .model=1, .version=DSP4_STAGE >= 112 ? 1 : DSP4_STAGE,
        .bytes=sizeof(Dsp4), .reset=reset, .sync=sync_board, .state=state,
        .read=read_board, .write=write_board,
    };
    if (offset != 0x7fc0 || length != 0x100000 || h[21] != 0x30 || h[22] != 3 ||
        h[23] != 10 || h[24] || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
