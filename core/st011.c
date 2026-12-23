// Isolated mapper 17. The high halves carry ROM even in the DSP banks.
#include "st011.h"
#include <stddef.h>

#if ST011_STAGE == 125
typedef struct {
    uint8_t status;
} St011;
#endif

#if ST011_STAGE == 125
// Probe only. Capture the first shared RAM and port transactions independently.
static uint32_t first[4];
const uint32_t *st011_trace(void) { return first; }

#else
#define observe(bank, a, write, v) ((void)0)
#endif

static void reset(Cart *c) {
#if ST011_STAGE == 125
    *(St011 *)c->deviceState = (St011){0};
#else
    St011 *d = c->deviceState;
    d->cpu = (UpdCpu){0};
#endif
#if ST011_STAGE == 125
    for (unsigned i = 0; i < 4; i++) first[i] = 0;
#endif
    cart_schedule(c, UINT64_MAX);
}

static void sync_board(Cart *c, uint64_t now) {
    (void)c;
    (void)now;
}

static void state(Cart *c, StateHandler *sh) {
    St011 *d = c->deviceState;
#if ST011_STAGE == 125
    sh_handleBytes(sh, &d->status, NULL);
#else
    sh_handleByteArray(sh, d->identity, sizeof d->identity);
    UpdCpu *u = &d->cpu;
    sh_handleWordArray(sh, u->stack, 16);
    sh_handleWords(sh, &u->pc, &u->rp, &u->dp, &u->sp, &u->si, &u->so, &u->k, &u->l,
                   &u->m, &u->n, &u->acc[0], &u->acc[1], &u->tr, &u->trb,
                   &u->dr, &u->sr, &u->flags[0], &u->flags[1], NULL);
#endif
}

static bool port(uint8_t bank, uint16_t a) {
    return (bank & 0x78) == 0x60 && a < 0x4000;
}

#if ST011_STAGE == 125
static void observe(uint8_t bank, uint16_t a, bool write, uint8_t v) {
    unsigned i = port(bank, a) ? 0 : 2;
    if (!first[i]) {
        first[i] = (unsigned)bank << 16 | a;
        first[i+1] = (unsigned)write << 8 | v;
    }
}

#endif

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (a >= 0x8000) return c->rom[((bank & 15) << 15) | (a & 0x7fff)];
    uint8_t v;
    if (port(bank, a)) {
#if ST011_STAGE >= 129
        St011 *d = c->deviceState;
        v = upd_port(&d->cpu, a, 0, 0);
#else
        v = 0;
#endif
    }
    else if ((bank & 0x78) == 0x68) v = c->ram[a & 4095];
    else return c->snes->openBus;
    observe(bank, a, false, v);
    return v;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if ((bank & 0x78) == 0x68 && a < 0x8000) c->ram[a & 4095] = v;
    else if (!port(bank, a)) return;
#if ST011_STAGE >= 129
    else {
        St011 *d = c->deviceState;
        upd_port(&d->cpu, a, 1, v);
    }
#endif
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
