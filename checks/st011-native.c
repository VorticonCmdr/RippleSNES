#include "st011.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static void check(bool pal, bool batch) {
    fast=batch;
    unsigned length=1<<19;
    uint8_t *rom=calloc(1,length), *h=rom+0x7fc0;
    h[21]=48; h[22]=246; h[23]=9; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==17);
    free(rom);
#if ST011_STAGE >= 134
    unsigned mapped=0;
    for (unsigned i=0;i<2048;i++) {
        unsigned bank=i>>3, address=(i&7)<<13;
        const BusPage *page=s->cart->pages+i;
        if (bank==126 || bank==127 || (!(bank&64) && !address)) continue;
        assert(!page->write);
        if (address<32768) {
            assert(!page->read);
            continue;
        }
        mapped++;
        assert(page->mask==8191 && page->read);
        for (unsigned j=0;j<=8191;j+=8191) {
            unsigned offset=((bank&15)<<15)+(address&32767)+j;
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
#if ST011_STAGE >= 130
    St011 *d=s->cart->deviceState;
    cart_reset(s->cart);
    uint64_t origin=s->cycles;
    d->rom.program[3]=0xc00000 | (0x1234<<6) | 6;
    d->rom.program[4]=0xc00000 | (0xabcd<<6) | 15;
    snes_runCycles(s,4);
    assert(!snes_read(s,0x600001) && d->cpu.pc==2);
    snes_runCycles(s,2);
    assert(snes_read(s,0x600001)==128 && d->cpu.pc==4);
    snes_runCycles(s,2);
    snes_write(s,0x680000,0x77);
    assert(snes_read(s,0x680001)==0xab && snes_read(s,0x680000)==0x77);
    assert(snes_read(s,0x600000)==0x34 && snes_read(s,0x600000)==0x12);
    for (unsigned i=0;i<5000;i++) {
        snes_runCycles(s,2*(1+i%89));
        if (i%7) continue;
        cart_sync(s->cart);
        uint64_t ticks=(s->cycles-origin)*(pal?15000000:165000000);
        unsigned denominator=pal?21281370:236250000;
        assert(d->cpu.pc==((ticks/denominator)&16383));
        assert((uint64_t)d->phase*denominator==(ticks%denominator)*(pal?709379:63));
    }
    for (unsigned pending=0;pending<2;pending++) {
        cart_reset(s->cart);
        d->cpu.sr=pending<<15;
        d->cpu.k=3;
        d->cpu.l=2;
        d->rom.program[0]=(0x4bc | pending<<1)<<13;
        snes_runCycles(s,100);
        cart_sync(s->cart);
        assert(!d->cpu.pc && d->cpu.n==12);
        // Toggle the request and verify a previously taken branch now exits.
        d->cpu.sr^=0x8000;
        snes_runCycles(s,4);
        cart_sync(s->cart);
        assert(d->cpu.pc>=2 && d->cpu.pc<=3);
    }
#elif ST011_STAGE == 129
    St011 *d=s->cart->deviceState;
    d->rom.program[0]=0xc00000 | (0x1234<<6) | 6;
    d->rom.program[1]=0x9f; // DR to RAM without setting request
    d->rom.program[2]=0xc00000 | (0x400<<6) | 7;
    d->rom.program[3]=0xf6; // RAM to DR
    upd_step(&d->cpu,&d->rom,s->cart->ram);
    assert(snes_read(s,0xe73fff)==0x80);
    assert(snes_read(s,0x600000)==0x34);
    assert(snes_read(s,0x600001)==0x90);
    snes_write(s,0xe00000,0x76);
    assert(!snes_read(s,0x600001));
    upd_step(&d->cpu,&d->rom,s->cart->ram);
    assert(snes_read(s,0x680000)==0x34 && snes_read(s,0xef7001)==0x76);
    snes_write(s,0x680000,0x89);
    upd_step(&d->cpu,&d->rom,s->cart->ram);
    upd_step(&d->cpu,&d->rom,s->cart->ram);
    assert(snes_read(s,0x600001)==0x84);
    assert(snes_read(s,0x600000)==0x89 && snes_read(s,0x600001)==4);
    cart_reset(s->cart);
    snes_write(s,0x600000,0x99);
    assert(snes_read(s,0x600001)==16);
    cart_reset(s->cart);
    assert(!snes_read(s,0x600001) && snes_read(s,0x680000)==0x89);
#endif
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("ST011 PAL=%u batch=%u clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
