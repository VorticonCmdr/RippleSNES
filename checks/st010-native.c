#include "st010.h"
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
    h[21]=48; h[22]=246; h[23]=10; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==14);
    free(rom);
#if ST010 >= 105
    unsigned mapped=0;
    for (unsigned i=0;i<2048;i++) {
        unsigned bank=i>>3, address=(i&7)<<13;
        const BusPage *page=s->cart->pages+i;
        if (bank==126 || bank==127 || (!(bank&64) && !address)) continue; // WRAM
        assert(!page->write);
        if (address<32768) {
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
    assert(mapped==1016);
#endif
    snes_runCycles(s,64);
    for (unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for (unsigned i=0;i<3;i++) {
            uint64_t start=s->cycles;
            snes_cpuRead(s,i==0?0x008000:i==1?0x808000:0x680000);
            assert(s->cycles-start==(i==1 && mode ? 6 : 8));
        }
    }
    for (unsigned bank=0x68;bank<=0x6f;bank++)
        for (unsigned i=0;i<8;i++) {
            unsigned base=(bank<<16)+(i<<12);
            snes_write(s,base+0xfff,i+bank);
            assert(snes_read(s,0xe80fff)==i+bank);
            assert(snes_read(s,base+0x800000+4095)==i+bank);
        }
#if ST010 >= 100
    const unsigned r=0x680000;
    snes_write(s,r+32,6);
    snes_write(s,r+33,128);
    assert(!snes_read(s,r+33));
    snes_write(s,0x600000,0);
    snes_write(s,r,9);
    snes_write(s,r+2,7);
    snes_write(s,r+16,77);
    snes_write(s,r+32,6);
    snes_write(s,r+33,128);
    uint64_t deadline=s->cycles+64;
    assert(s->cartEvent==deadline);
    snes_runCycles(s,12);
    snes_write(s,r,3);
    snes_write(s,r+32,8);
    snes_write(s,r+33,128);
    snes_write(s,r+34,9);
    assert(s->cartEvent==deadline && snes_read(s,r+32)==6);
    snes_runCycles(s,50);
    cart_sync(s->cart);
    assert(snes_read(s,r+33)==128 && snes_read(s,r+16)==77);
    snes_runCycles(s,2);
    assert(s->cycles==deadline && !snes_read(s,r+33) && !snes_read(s,r+32));
    assert(snes_read(s,r+16)==126 && snes_read(s,r)==3 && snes_read(s,r+34)==9);
    snes_runCycles(s,2);
    snes_write(s,r+32,6);
    snes_write(s,r+33,128);
#if ST010 >= 105
    // Finish a request during a six-clock CPU fetch on the fixed page.
    deadline=s->cartEvent;
    snes_runCycles(s,60);
    assert(snes_read(s,r+33)==128);
    assert(snes_cpuRead(s,0x808000)==0x78 && s->cycles==deadline+2);
    assert(s->cartEvent==UINT64_MAX && snes_read(s,r+16)==42);
    snes_write(s,r+16,126);
    snes_write(s,r+32,6);
    snes_write(s,r+33,128);
#endif
    cart_reset(s->cart);
    snes_runCycles(s,80);
    assert(!snes_read(s,r+33) && snes_read(s,r+16)==126);
#endif
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("ST010 PAL=%u batch=%u clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
