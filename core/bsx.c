// Explicit multi-image device. Never selected by an ordinary ROM header.
#include "bsx.h"
#include <stdlib.h>
#include <string.h>

// Only materialize pages actually read. A commit can replace thousands
// of pages, but normally a handful were touched since the last change.
// SRAM and ports share an 8 KiB page with other devices and stay slow.
#if BSX_STAGE >= 154 && defined(BUS_MAP)
static void invalidate(Cart *c) {
    Bsx *d=c->deviceState;
    while (d->count) c->pages[d->mapped[--d->count]].read=NULL;
}
static void remember(Cart *c,unsigned index,uint8_t *base) {
    Bsx *d=c->deviceState;
    BusPage *p=&c->pages[index];
    if (!p->read) {
        d->mapped[d->count++]=index;
        p->read=base;
    }
}
#else
#define invalidate(c) ((void)0)
#define remember(c,i,p) ((void)0)
#endif

static void reset_board(Cart *c) {
    Bsx *d=c->deviceState;
    invalidate(c);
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
    case MCC_PACK:
        if (!d->inserted) break;
        if (d->io.mode==ARRAY_READ)
            remember(c,((unsigned)bank<<3)|(a>>13),d->flash+(w.offset&~8191u));
        return flash_read(&d->io,d->flash,w.offset);
    case MCC_ROM:
        remember(c,((unsigned)bank<<3)|(a>>13),c->rom+(w.offset&~8191u));
        return c->rom[w.offset];
    case MCC_SAVE: return c->ram[w.offset];
    case MCC_PSRAM:
        remember(c,((unsigned)bank<<3)|(a>>13),d->psram+(w.offset&~8191u));
        return d->psram[w.offset];
    case MCC_PORT: return ((d->map.active>>w.offset)&1)<<7;
    }
    return c->snes->openBus;
}
static void write_board(Cart *c,uint8_t bank,uint16_t a,uint8_t v) {
    Bsx *d=c->deviceState;
    Window w=mcc_window(d->map.active,((unsigned)bank<<16)|a);
    switch (w.owner) {
    case MCC_PACK:
        if (d->inserted && (d->map.active&4096)) {
            unsigned before=d->io.mode;
            flash_write(&d->io,&d->info,d->flash,w.offset,v,d->map.active&8192);
            if (before==ARRAY_READ && d->io.mode!=ARRAY_READ) invalidate(c);
        }
        if (d->io.busy && d->deadline==UINT64_MAX) {
            d->deadline=c->snes->cycles+ERASE_CLOCKS;
            cart_schedule(c,d->deadline);
        }
        break;
    case MCC_PORT:
        if (w.offset==14 && (v&128) && d->map.active!=d->map.pending) invalidate(c);
        mcc_write(&d->map,w.offset,v);
        break;
    case MCC_SAVE: c->ram[w.offset]=v; break;
    case MCC_PSRAM: d->psram[w.offset]=v; break;
    }
}
#include "bsx_state.h"
static const CartDevice mcc={
    .mapper=19,.version=2,.bytes=sizeof(Bsx),.ramBytes=BSX_SRAM,.battery=true,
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
