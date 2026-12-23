#include "dsp2.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static void check(bool pal, bool batch) {
    fast=batch;
    unsigned length=1<<20;
    uint8_t *rom=calloc(1,length), *h=rom+0x7fc0;
    h[21]=32; h[22]=5; h[23]=10; h[24]=5; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==12);
    free(rom);
#if DSP2 >= 89
    Cart *cart=s->cart;
    for (unsigned i=0; i<2048; ++i) {
        unsigned bank=i>>3, addr=(i&7)<<13;
        const BusPage *p=&cart->pages[i];
        if (bank==0x7e || bank==0x7f || (!(bank&64) && addr==0)) continue;
        if ((bank&0x60) || addr<0x8000) {
            assert(!p->read && !p->write);
            continue;
        }
        assert(p->read && !p->write && p->mask==8191);
        assert(p->read==cart->rom+((bank&31)<<15)+(addr&0x7fff));
        for (unsigned j=0; j<8192; j+=8191)
            assert(p->read[j]==cart->device->read(cart,bank,addr+j));
    }
#endif
    assert(snes_read(s,0xbfffff)==0x84);
    snes_write(s,0x3f8000,3);
    uint64_t start=s->cycles;
    assert(s->cartEvent==start+8);
    snes_runCycles(s,6);
    assert(snes_read(s,0x20c000)==4 && snes_read(s,0xa08000)==3);
#if DSP2 >= 88
    unsigned n=snes_saveState(s,NULL);
    uint8_t *save=malloc(n);
    assert(snes_saveState(s,save)==n && dsp2_valid_state(save,n));
    snes_runCycles(s,12);
    assert(snes_loadState(s,save,n) && s->cartEvent==start+8 && s->cycles==start+6);
    free(save);
#endif
    snes_write(s,0xbfbfff,0x55);
    assert(s->cartEvent==start+8);
    snes_runCycles(s,2);
    assert(snes_read(s,0x20c000)==0x84 && snes_read(s,0x208000)==3);
    snes_write(s,0xa08000,15);
    snes_runCycles(s,10);
    assert(snes_read(s,0xbfffff)==0x84 && snes_read(s,0x208000)==0x80);
    snes_write(s,0x208000,5);
    snes_reset(s,true);
    assert(s->cartEvent==UINT64_MAX && snes_read(s,0x208000)==0x80);
    printf("DSP-2 PAL=%u batch=%u deadline +8\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
