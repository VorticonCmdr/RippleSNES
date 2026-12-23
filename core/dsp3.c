// SHVC-1B3B-01, 1 MiB FastROM and 8 KiB battery-backed SRAM.
#include "dsp3.h"
#include <string.h>

#if DSP3_STAGE == 115 || DSP3_STAGE == 122
#include "../checks/league-trace.h"
LeagueTrace *dsp3_trace(void) { return &league; }
static uint8_t sample(unsigned tag, unsigned address, uint8_t value) {
    if (!league.size) league.reserved[0] = address;
    if (tag == 3 && !league.reserved[1]) league.reserved[1] = address;
    return league_sample(tag,value);
}
#else
#define sample(tag,address,value) (value)
#endif

#if DSP3_STAGE == 115
typedef struct { uint16_t data, status, phase; } Dsp3;
static uint8_t transfer(Cart *c, bool write, uint8_t v) {
    (void)c;
    return write ? v : 128;
}
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
#else
#include "dsp3_protocol.h"
#if DSP3_STAGE >= 123
#include "dsp3_state.h"
#endif
#endif

static void state(Cart *c, StateHandler *sh) {
    sh_handleByteArray(sh,c->deviceState,sizeof(Dsp3));
}
static void reset(Cart *c) {
    Dsp3 *d=c->deviceState;
    memset(d,0,sizeof *d);
    d->data=0x80;
    d->status=0x84;
    cart_schedule(c,UINT64_MAX);
#if DSP3_STAGE == 115 || DSP3_STAGE == 122
    memset(&league,0,32);
#endif
}
static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    unsigned b=bank&127;
    if (bank==126 || bank==127) return c->snes->openBus;
    if (a<0x8000) {
        if (b>=112) return c->ram[a&8191];
    } else if (b<32) return c->rom[(b<<15)+(a&32767)];
    else if (b<64) {
        Dsp3 *d=c->deviceState;
        if (a>=0xc000) return sample(2,(bank<<16)|a,d->status);
        return sample(0,(bank<<16)|a,transfer(c,false,0));
    }
    return c->snes->openBus;
}
static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    unsigned b=bank&127;
    if (bank==126 || bank==127) return;
    if (a<0x8000 && b>=112) c->ram[a&8191]=v;
    if (b>=32 && b<64 && a>=0x8000 && a<0xc000) {
#if DSP3_STAGE == 115 || DSP3_STAGE == 122
        Dsp3 *d=c->deviceState;
        sample(!d->phase && d->status==0x84 ? 3 : 1,(bank<<16)|a,v);
#endif
        transfer(c,true,v);
    }
}
const CartDevice *dsp3_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device={
        .mapper=16, .model=1, .version=DSP3_STAGE>=122 ? 1 : DSP3_STAGE,
        .ramBytes=8192, .battery=true, .bytes=sizeof(Dsp3),
        .state=state, .reset=reset, .sync=sync_board, .read=read_board, .write=write_board
    };
    if (offset!=0x7fc0 || length!=0x100000 || h[21]!=48 || h[22]!=5 || h[23]!=10 ||
        h[24]!=3 || h[26]!=178 || h[61]<128 || (h[28]^h[30])!=255 || (h[29]^h[31])!=255)
        return NULL;
    return &device;
}
