#include "dsp3.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static void check(bool pal, bool batch) {
    fast=batch;
    unsigned length=1<<20;
    uint8_t *rom=calloc(1,length), *h=rom+0x7fc0;
    h[21]=48; h[22]=5; h[24]=3; h[26]=178; h[23]=10; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==16);
    free(rom);
#if DSP3_STAGE >= 124
    unsigned mapped=0;
    for (unsigned i=0;i<2048;i++) {
        unsigned bank=i>>3, address=(i&7)<<13;
        const BusPage *page=s->cart->pages+i;
        if (bank==126 || bank==127 || (!(bank&64) && !address)) continue; // WRAM
        assert(!page->write);
        if (address<32768 || (bank&0x60)) {
            assert(!page->read);
            continue;
        }
        mapped++;
        assert(page->mask==8191 && page->read);
        for (unsigned j=0;j<=8191;j+=8191) {
            unsigned offset=((bank&31)<<15)+(address&32767)+j;
            assert(page->read+j==s->cart->rom+offset);
            assert(page->read[j]==s->cart->device->read(s->cart,bank,address+j));
        }
    }
    assert(mapped==256);
#endif
    snes_runCycles(s,64);
    for (unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for (unsigned i=0;i<4;i++) {
            uint64_t start=s->cycles;
            unsigned a=0x8000 | ((i&1)<<23) | ((i&2)?0x200000:0);
            assert(snes_cpuRead(s,a)==(i&2?128:120));
            assert(s->cycles-start==((i&1) && mode ? 6 : 8));
        }
    }
    for (unsigned b=0;b<256;b++) {
        if ((b&96)!=32) continue;
        assert(snes_read(s,(b<<16)|0xbfff)==128);
        assert(snes_read(s,(b<<16)|0xc000)==132);
    }
#if DSP3_STAGE >= 116
    unsigned data=0x208000, status=0xbfc000;
    for (unsigned reset=0;reset<2;reset++) {
        snes_write(s,data,15);
        uint64_t due=s->cycles+8;
        assert(s->cartEvent==due && !snes_read(s,status));
        snes_runCycles(s,6);
        snes_write(s,data,1);
        assert(snes_read(s,data)==15 && !snes_read(s,status));
        if (reset) cart_reset(s->cart);
        snes_runCycles(s,2);
        assert(s->cycles==due && snes_read(s,status)==(reset?132:128));
        if (reset) continue;
        snes_runCycles(s,2);
        snes_write(s,data,42);
        assert(snes_read(s,status)==144);
        snes_write(s,data+1,0);
        snes_runCycles(s,8);
        assert(snes_read(s,data)==0 && snes_read(s,data)==0);
        snes_runCycles(s,8);
        assert(snes_read(s,status)==132);
    }
#endif
#if DSP3_STAGE >= 124
    snes_write(s,data,3);
    snes_runCycles(s,8);
    snes_write(s,data,63);
    snes_write(s,data,0);
    uint64_t event=s->cartEvent;
    snes_runCycles(s,4);
    assert(!snes_read(s,status));
    assert(snes_cpuRead(s,0x808000)==120 && s->cycles==event+2);
    assert(snes_read(s,status)==128 && snes_read(s,data)==63);
#endif
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("DSP-3 PAL=%u batch=%u clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
