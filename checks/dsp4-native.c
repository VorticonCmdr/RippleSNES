#include "dsp4.h"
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
    h[21]=48; h[22]=3; h[23]=10; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==15);
    free(rom);
#if DSP4_STAGE >= 114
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
            unsigned a=0x8000 | ((i&1)<<23) | ((i&2)?0x300000:0);
            assert(snes_cpuRead(s,a)==(i&2?255:120));
            assert(s->cycles-start==((i&1) && mode ? 6 : 8));
        }
    }
    for (unsigned b=0;b<256;b++) {
        if ((b&112)!=48) continue;
        assert(snes_read(s,(b<<16)|0xbfff)==255);
        assert(snes_read(s,(b<<16)|0xc000)==128);
    }
#if DSP4_STAGE >= 107
    const unsigned data=0x308000, status=0xbfc000;
    for (unsigned trial=0;trial<2;trial++) {
        const uint8_t bytes[]={0,0,0,7,2,0};
        for (unsigned i=0;i<6;i++) snes_write(s,data+(i&1),bytes[i]);
        uint64_t deadline=s->cycles+8;
        assert(s->cartEvent==deadline && snes_read(s,status)==0);
        snes_runCycles(s,6);
        snes_write(s,data,15);
        assert(snes_read(s,data)==255 && snes_read(s,status)==0);
        if (!trial) cart_reset(s->cart);
        snes_runCycles(s,2);
        assert(s->cycles==deadline && snes_read(s,status)==128);
        assert(snes_read(s,data)==(trial?0:255));
        snes_runCycles(s,2);
        assert(snes_read(s,data+1)==(trial?14:255));
        cart_reset(s->cart);
    }
#endif
#if DSP4_STAGE >= 114
    // A six-clock FastROM fetch crosses a pending command deadline.
    const uint8_t multiply[]={0,0,9,0,7,0};
    for (unsigned i=0;i<sizeof multiply;i++) snes_write(s,data,multiply[i]);
    snes_runCycles(s,4);
    uint64_t due=s->cartEvent;
    assert(snes_read(s,status)==0);
    assert(snes_cpuRead(s,0x808000)==0x78 && s->cycles==due+2);
    assert(snes_read(s,status)==128 && snes_read(s,data)==63);
#endif
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("DSP-4 PAL=%u batch=%u clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
