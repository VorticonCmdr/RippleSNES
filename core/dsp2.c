// SHVC-1B5B-02. Keep disputed aliases out of the byte stream.
#include "dsp2.h"
#include <stddef.h>

#if DSP2 == 83 || DSP2 == 87
#include "../checks/league-trace.h"
LeagueTrace *dungeon_trace(void) { return &league; }
#define SAMPLE(op,v) league_sample(op,v)
#else
#define SAMPLE(op,v) (v)
#endif

#if DSP2 == 83
typedef struct {
    uint8_t command, pending;
} Dsp2;

static void reset(Cart *c) {
    *(Dsp2 *)c->deviceState = (Dsp2){0};
}

static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }

static void state(Cart *c, StateHandler *sh) {
    Dsp2 *d = c->deviceState;
    sh_handleBytes(sh,&d->command,&d->pending,NULL);
}

static uint8_t status(const Cart *c) { return ((Dsp2 *)c->deviceState)->pending ? 4 : 0x84; }
static uint8_t take(Cart *c) {
    Dsp2 *d = c->deviceState;
    return d->pending ? d->command : 0x80;
}
static void put(Cart *c, uint8_t v) {
    Dsp2 *d = c->deviceState;
    if (!d->pending && v != 0x80) {
        d->command = v;
        d->pending = 1;
    }
}

#else
#include "dsp2_protocol.h"
#endif

static bool ram(unsigned bank) {
    return (bank & 0x70) == 0x70 && bank != 0x7e && bank != 0x7f;
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (ram(bank)) return c->ram[a & 0x7fff];
    unsigned b = bank & 127;
    if (a >= 0x8000) {
        if (b < 0x20) return c->rom[(b << 15) | (a & 0x7fff)];
        if (b < 0x40) {
            if (a >= 0xc000) return SAMPLE(2,status(c));
            return SAMPLE(0,take(c));
        }
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if (ram(bank)) c->ram[a & 0x7fff] = v;
    if ((bank & 0x60) == 0x20 && a >= 0x8000 && a < 0xc000) {
#if DSP2 == 83
        if (!league.reserved[0] && v != 0x80) league.reserved[0] = ((unsigned)bank << 16) | a;
        league_sample(1,v);
#elif DSP2 == 87
        // An accepted write during output starts the next command.
        unsigned phase = ((Dsp2 *)c->deviceState)->phase;
        league_sample(status(c) != 4 && (phase == COMMAND || phase == OUTPUT) ? 3 : 1,v);
#endif
        put(c,v);
    }
}

const CartDevice *dsp2_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=12, .model=1, .version=DSP2>=87 ? 87 : DSP2, .bytes=sizeof(Dsp2),
        .ramBytes=32768, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x100000 || h[21] != 0x20 || h[22] != 5 ||
        h[23] != 10 || h[24] != 5 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
