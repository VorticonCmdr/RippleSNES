// Isolated mapper 17. The high halves carry ROM even in the DSP banks.
#include "st011.h"
#include <stddef.h>
#include <string.h>

#if ST011_STAGE == 125
typedef struct {
    uint8_t status;
} St011;
// Probe only. Capture the first shared RAM and port transactions independently.
static uint32_t first[4];
const uint32_t *st011_trace(void) { return first; }
#elif ST011_STAGE == 131
#include "../checks/st011-trace.h"
#else
#define observe(c, bank, a, write, v) ((void)0)
#endif

static void reset(Cart *c) {
#if ST011_STAGE == 125
    *(St011 *)c->deviceState = (St011){0};
    memset(first, 0, sizeof first);
#else
    St011 *d = c->deviceState;
    d->cpu = (UpdCpu){0};
    d->last = c->snes->cycles;
    d->phase = 0;
#endif
#if ST011_STAGE == 131
    trace.count = trace.overflow = 0;
#endif
    cart_schedule(c, UINT64_MAX);
}

static void sync_board(Cart *c, uint64_t now) {
#if ST011_STAGE >= 130
    // No asynchronous IRQ or bus master. Catch up before each visible
    // transfer and at frame end. Carry the exact 15 MHz remainder.
    St011 *d = c->deviceState;
    bool pal = c->snes->palTiming;
    unsigned den = pal ? 709379 : 63;
    uint64_t ticks = d->phase + (now - d->last) * (pal ? 500000 : 44);
    d->last = now;
    d->phase = ticks % den;
    uint64_t n = ticks / den;
#if ST011_STAGE >= 134
    // A taken JRQM/JNRQM back to itself cannot observe a changed request
    // until the next host access. Execute once to settle the multiplier.
    if (n > 1) {
        unsigned pc = d->cpu.pc;
        upd_step(&d->cpu, &d->rom, c->ram);
        n--;
        unsigned branch = d->rom.program[pc] >> 13;
        if (d->cpu.pc == pc && (branch == 0x4be || branch == 0x4bc)) return;
    }
#endif
    while (n--) upd_step(&d->cpu, &d->rom, c->ram);
#else
    (void)c;
    (void)now;
#endif
}

static void state(Cart *c, StateHandler *sh) {
    St011 *d = c->deviceState;
#if ST011_STAGE == 125
    sh_handleBytes(sh, &d->status, NULL);
#else
#if ST011_STAGE >= 130
    // Cart RAM precedes this record. Frame-end synchronization already
    // materialized the DSP writes before the snapshot began.
    if (!sh->saving) d->last = c->snes->cycles;
    sh_handleInts(sh, &d->phase, NULL);
#endif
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
static void observe(Cart *c, uint8_t bank, uint16_t a, bool write, uint8_t v) {
    (void)c;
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
    } else if ((bank & 0x78) == 0x68) v = c->ram[a & 4095];
    else return c->snes->openBus;
    observe(c, bank, a, false, v);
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
    observe(c, bank, a, true, v);
}

const CartDevice *st011_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=17, .model=1, .version=ST011_STAGE >= 133 ? 1 : ST011_STAGE, .bytes=sizeof(St011),
        .ramBytes=4096, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x7fc0 || length != 0x80000 || h[21] != 0x30 || h[22] != 0xf6 ||
        h[23] != 9 || h[24] != 0 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}

#if ST011_STAGE >= 130
// Reject invalid pointers and mismatched firmware before restoring any RAM.
bool st011_valid_state(const uint8_t *input, unsigned length, const Cart *c) {
    enum { CYCLES=74, RECORD=4+32+68 };
    if (length < CYCLES+8+9+RECORD) return false;
    const uint8_t *p = input + length - RECORD;
    const St011 *d = c->deviceState;
    uint64_t cycles, event;
    uint32_t phase;
    memcpy(&cycles, input+CYCLES, 8);
    memcpy(&event, p-9, 8);
    memcpy(&phase, p, 4);
    unsigned den = c->snes->palTiming ? 709379 : 63;
    unsigned num = c->snes->palTiming ? 500000 : 44;
    if ((cycles & 1) || cycles > UINT64_MAX-1000000 || event != UINT64_MAX || p[-1] ||
        phase != ((cycles % den) * num) % den || memcmp(p+4, d->identity, 32)) return false;
    uint16_t words[34];
    memcpy(words, p+36, sizeof words);
    for (unsigned i=0; i<=16; i++) if (words[i] >= 16384) return false;
    return words[17] < 2048 && words[18] < 2048 && words[19] < 16 &&
           !(words[31] & 0x7c) && words[32] < 64 && words[33] < 64;
}
#endif
