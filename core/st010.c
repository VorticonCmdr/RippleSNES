// SHVC-1DS0B-20. The 4 KiB data RAM inside the DSP is also the battery.
#include "st010.h"
#include <stddef.h>

#if ST010 == 99 || ST010 == 103
#include "../checks/league-trace.h"
LeagueTrace *st010_trace(void) { return &league; }
#endif

#if ST010 >= 100
#include <string.h>
#include "st010_commands.h"
#endif

typedef struct {
    uint8_t enabled, command, execute;
#if ST010 >= 100
    // Last input pair is at $e0. Keep concurrent host writes separate.
    uint8_t operands[0xe2];
#endif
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
#if ST010 >= 100
    sh_handleByteArray(sh, d->operands, sizeof d->operands);
#endif
}

static void sync_board(Cart *c, uint64_t now) {
    (void)now;
#if ST010 >= 100
    St010 *d = c->deviceState;
    // The scheduler disarms the deadline before invoking us. The same
    // callback also runs at frame boundaries and before bus accesses.
    if (!(d->execute & 128) || c->snes->cartEvent != UINT64_MAX) return;
    st010_complete(c->ram, d->operands, d->command);
    memset(d->operands, 0, sizeof d->operands);
    d->command = d->execute = 0;
#else
    (void)c;
#endif
}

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
        if (!d->enabled || (d->execute & 128)) return;
        if (i == 0x20) d->command = v;
        else {
            d->execute = v;
            if (v & 128) {
#if ST010 >= 100
                memcpy(d->operands, c->ram, sizeof d->operands);
                cart_schedule(c, c->snes->cycles + ST010_DELAY);
#endif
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
        .mapper=14, .model=1, .version=ST010 < 103 ? ST010 : 1, .bytes=sizeof(St010),
        .ramBytes=4096, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x100000 || h[21] != 0x30 || h[22] != 0xf6 ||
        h[23] != 10 || h[24] != 0 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}

#if ST010 >= 104
// Validate the record before the loader mutates any live machine state.
// Version 1 stores three register bytes followed by the request snapshot.
bool st010_valid_state(const uint8_t *input, unsigned length) {
    enum { CYCLES=74, RECORD=3+0xe2 };
    if (length < CYCLES+8+9+RECORD) return false;
    const uint8_t *r = input + length - RECORD;
    uint64_t now, event;
    memcpy(&now, input + CYCLES, 8);
    memcpy(&event, r - 9, 8);
    if (r[-1] || (now & 1) || now > UINT64_MAX - ST010_DELAY) return false;
    if (r[0] > 1 || (!r[0] && (r[1] || r[2]))) return false;
    if (r[2] & 128)
        return !(event & 1) && event > now && event - now <= ST010_DELAY;
    if (event != UINT64_MAX) return false;
    for (unsigned i = 3; i < RECORD; ++i) if (r[i]) return false;
    return true;
}
#endif
