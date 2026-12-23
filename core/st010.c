// SHVC-1DS0B-20. The 4 KiB data RAM inside the DSP is also the battery.
#include "st010.h"
#include <stddef.h>

#if ST010 == 99 || ST010 == 103
#include "../checks/league-trace.h"
LeagueTrace *st010_trace(void) { return &league; }
#endif

typedef struct {
    uint8_t enabled, command, execute;
} St010;

static void reset(Cart *c) {
    *(St010 *)c->deviceState = (St010){0};
    cart_schedule(c, UINT64_MAX);
#if ST010 == 99 || ST010 == 103
    league.size = league.overflow = league.reserved[0] = 0;
#endif
}

static void state(Cart *c, StateHandler *sh) {
    St010 *d = c->deviceState;
    sh_handleBytes(sh, &d->enabled, &d->command, &d->execute, NULL);
}

static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (a >= 0x8000) return c->rom[((bank & 31) << 15) | (a & 0x7fff)];
    St010 *d = c->deviceState;
    if ((bank & 0x78) == 0x60 && a < 0x4000) return 0x80;
    if ((bank & 0x78) != 0x68) return c->snes->openBus;
    unsigned i = a & 4095;
    if (i == 0x20) return d->command;
    if (i == 0x21) return d->execute;
    return c->ram[i];
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    St010 *d = c->deviceState;
    if ((bank & 0x78) == 0x60 && a < 0x4000) {
        d->enabled = 1;
        return;
    }
    if ((bank & 0x78) != 0x68 || a >= 0x8000) return;
    unsigned i = a & 4095;
    if (i == 0x20 || i == 0x21) {
        if (!d->enabled) return;
        if (i == 0x20) d->command = v;
        else {
            d->execute = v;
            if (v & 128) {
#if ST010 == 99 || ST010 == 103
                if (!league.size) league.reserved[0] = ((unsigned)bank << 16) | a;
                league_sample(d->command, v);
#endif
            }
        }
    } else c->ram[i] = v;
}

const CartDevice *st010_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=14, .model=1, .version=1, .bytes=sizeof(St010),
        .ramBytes=4096, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x100000 || h[21] != 0x30 || h[22] != 0xf6 ||
        h[23] != 10 || h[24] != 0 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
