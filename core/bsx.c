// Explicit multi-image device. Never selected by an ordinary ROM header.
#include "bsx.h"
#include <stdlib.h>
#include <string.h>

static void reset_board(Cart *c) {
    Bsx *d=c->deviceState;
    d->radio=(Receiver){0};
    d->io=(PackIO){.locks=65535};
    d->map=(Mcc){MCC_RESET,MCC_RESET};
    d->deadline=UINT64_MAX;
    cart_schedule(c,UINT64_MAX);
}
// 300 ms per block in the reference, rounded to the next NTSC tick pair.
enum { ERASE_CLOCKS=6443182 };
static void sync_board(Cart *c,uint64_t now) {
    Bsx *d=c->deviceState;
    while (d->io.busy && now>=d->deadline) {
        flash_finish(&d->io,&d->info,d->flash,d->map.active&8192);
        d->deadline=d->io.busy?d->deadline+ERASE_CLOCKS:UINT64_MAX;
        cart_schedule(c,d->deadline);
    }
}
static uint8_t read_board(Cart *c,uint8_t bank,uint16_t a) {
    Bsx *d=c->deviceState;
    Window w=mcc_window(d->map.active,((unsigned)bank<<16)|a);
    switch (w.owner) {
    case MCC_PACK: if (d->inserted) return flash_read(&d->io,d->flash,w.offset); break;
    case MCC_ROM: return c->rom[w.offset];
    case MCC_SAVE: return c->ram[w.offset];
    case MCC_PSRAM: return d->psram[w.offset];
    case MCC_PORT: return ((d->map.active>>w.offset)&1)<<7;
    }
    return c->snes->openBus;
}
static void write_board(Cart *c,uint8_t bank,uint16_t a,uint8_t v) {
    Bsx *d=c->deviceState;
    Window w=mcc_window(d->map.active,((unsigned)bank<<16)|a);
    switch (w.owner) {
    case MCC_PACK:
        if (d->inserted && (d->map.active&4096))
            flash_write(&d->io,&d->info,d->flash,w.offset,v,d->map.active&8192);
        if (d->io.busy && d->deadline==UINT64_MAX) {
            d->deadline=c->snes->cycles+ERASE_CLOCKS;
            cart_schedule(c,d->deadline);
        }
        break;
    case MCC_PORT: mcc_write(&d->map,w.offset,v); break;
    case MCC_SAVE: c->ram[w.offset]=v; break;
    case MCC_PSRAM: d->psram[w.offset]=v; break;
    }
}
static void state(Cart *c,StateHandler *sh) {
    Bsx *d=c->deviceState;
    sh_handleByteArray(sh,d->identity,BSX_ID);
}
static const CartDevice mcc={
    .mapper=19,.version=1,.bytes=sizeof(Bsx),.ramBytes=BSX_SRAM,.battery=true,
    .reset=reset_board,.sync=sync_board,.read=read_board,.write=write_board,.state=state,
};

bool bsx_mount(Snes *s,uint8_t *input,unsigned length,unsigned pack,unsigned receiver,unsigned seed) {
    if (length!=BSX_SIZE || (pack && pack!=BSX_SIZE) || receiver>2 || seed>=86400) return false;
    const uint8_t *tail=input+length+pack;
    uint32_t time;
    memcpy(&time,tail+1,4);
    if (tail[0]!=receiver || seed!=time || !(input[0x7ffd]&128) ||
        (pack && !memcmp(input,input+length,BSX_SIZE))) return false;
    Bsx *d=calloc(1,sizeof *d);
    if (!d) return false;
    d->inserted=pack!=0;
    d->info.locked=65535;
    for(unsigned i=0;i<16;i++) d->info.erased[i]=1;
    d->receiver=receiver;
    d->seed=seed;
    if (pack) memcpy(d->flash,input+length,pack);
    memcpy(d->identity,tail+5,BSX_ID);
    Cart *c=s->cart;
    c->device=&mcc;
    c->deviceState=d;
    c->board=0x42535801;
    cart_load(c,19,input,BSX_SIZE,BSX_SRAM);
    s->palTiming=false;
    snes_reset(s,true);
    return true;
}

uint8_t bsx_receive(Cart *c,uint8_t reg) {
    Bsx *d=c->deviceState;
    return bs_port(&d->radio,d->receiver,reg,0,0,c->snes->cycles,d->seed,c->snes->openBus);
}
void bsx_tune(Cart *c,uint8_t reg,uint8_t v) {
    Bsx *d=c->deviceState;
    bs_port(&d->radio,d->receiver,reg,1,v,c->snes->cycles,d->seed,c->snes->openBus);
}
