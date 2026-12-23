// ARM-LOROM-RAM, isolated probes. Save RAM overrides ROM in both halves.
#include "st018.h"
#include <stddef.h>
#include <string.h>

#if ST018_STAGE == 135
typedef struct { uint8_t status; } St018;
static unsigned first;
unsigned st018_first(void) { return first; }

#endif

#ifdef ST018_TRACE
#include "../checks/st018-trace.h"
#endif

static void reset(Cart *c) {
#ifdef ST018_TRACE
    trace.count=trace.overflow=0;
#endif
#if ST018_STAGE == 135
    first = 0;
#endif
#if ST018_STAGE >= 139
    St018 *d=c->deviceState;
    d->last=c->snes->cycles;
    d->phase=0;
    arm6_reset(&d->cpu);
    st018_bridge_reset(&d->bus);
#endif
    cart_schedule(c, UINT64_MAX);
}

#if ST018_STAGE >= 140
// 21.44 MHz divided by the regional master clock, in lowest terms.
static unsigned numerator(const Cart *c) { return c->snes->palTiming ? 2144000 : 23584; }
static unsigned denominator(const Cart *c) { return c->snes->palTiming ? 2128137 : 23625; }
#include "st018_state.h"

static void advance(St018 *d, uint32_t n) {
    St018Bridge *b=&d->bus.bridge;
    if (b->reset) return;
    if (b->boot) {
        if (n<b->boot) {
            b->boot-=n;
            return;
        }
        n-=b->boot;
        b->boot=0;
        b->status|=128;
    }
#if ST018_STAGE >= 144
    arm6_run(&d->cpu,&d->bus,n);
#else
    while (n--) {
        st018_timer(&d->bus,1);
        arm6_tick(&d->cpu,&d->bus);
    }
#endif
}

static void sync_board(Cart *c, uint64_t now) {
    St018 *d=c->deviceState;
    uint64_t ticks=(now-d->last)*numerator(c)+d->phase;
    d->last=now;
    unsigned den=denominator(c);
    d->phase=ticks%den;
    advance(d,ticks/den);
}
#else
static void sync_board(Cart *c, uint64_t now) {
    (void)c;
    (void)now;
}

static void st018_state(Cart *c, StateHandler *sh) {
    St018 *d = c->deviceState;
#if ST018_STAGE == 135
    sh_handleBytes(sh, &d->status, NULL);
#else
    sh_handleByteArray(sh, d->bus.ram, ST018_RAM);
#endif
}

#endif

static uint8_t port(Cart *c, uint8_t bank, uint16_t a, bool write, uint8_t v) {
    (void)c;
#if ST018_STAGE == 135
    if (!first) first = (unsigned)bank << 16 | a;
#endif
#if ST018_STAGE >= 139
    St018 *d=c->deviceState;
    bool held=d->bus.bridge.reset;
#ifdef ST018_TRACE
    unsigned before=d->bus.bridge.status;
#endif
    uint8_t result=st018_host(&d->bus,a,write,v);
#ifdef ST018_TRACE
    observe(c,bank,a,write,write?v:result,before,d->bus.bridge.status);
#endif
    if (!held && d->bus.bridge.reset) arm6_reset(&d->cpu);
    return result;
#else
    return write ? v : 0;
#endif
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    unsigned b = bank & 127;
    if (b >= 0x70) return c->ram[a & 8191];
    if (b >= 0x40 || a >= 0x8000) return c->rom[((b & 15) << 15) | (a & 32767)];
    if ((a >> 8) == 0x38) return port(c, bank, a, false, 0);
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    unsigned b = bank & 127;
    if (b >= 0x70) c->ram[a & 8191] = v;
    else if (b < 0x40 && (a >> 8) == 0x38) port(c, bank, a, true, v);
}

const CartDevice *st018_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=18, .model=1, .version=1, .bytes=sizeof(St018),
        .ramBytes=8192, .battery=true, .reset=reset, .sync=sync_board,
        .read=read_board, .write=write_board, .state=st018_state,
    };
    if (offset != 0x7fc0 || length != 0x80000 || h[-1] != 2 || h[21] != 0x30 ||
        h[22] != 0xf5 || h[23] != 9 || h[24] != 3 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
