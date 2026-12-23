#include "st018.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }
static uint64_t ticks(Snes *s) {
    return s->cycles*(s->palTiming ? 21440000 : 235840000)/(s->palTiming ? 21281370 : 236250000);
}

static void check(bool pal, bool batch) {
    fast=batch;
    uint8_t *rom=calloc(1,524288), *h=rom+0x7fc0;
    h[-1]=2; h[21]=48; h[22]=245; h[23]=9; h[24]=3; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128; rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,524288) && s->cart->type==18);
    free(rom);
    St018 *d=s->cart->deviceState;
    const uint32_t program[]={
        0xe3a00101,0xe5d01020,0xe3110008,0x0afffffc,0xe5d02010,0xe222205a,
        0xe5c02000,0xe5c02010,0xeafffffe,
    };
    memcpy(d->bus.program,program,sizeof program);
    for (unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for (unsigned i=0;i<4;i++) {
            uint64_t start=s->cycles;
            snes_cpuRead(s,(unsigned[]){0x008000,0x808000,0x700000,0x003804}[i]);
            assert(s->cycles-start==(i==3 || (i==1 && mode) ? 6 : 8));
        }
    }
    snes_write(s,0x3804,1);
    snes_runCycles(s,100);
    assert(!snes_read(s,0x3804) && d->bus.bridge.boot==65536);
    snes_write(s,0x3804,0);
    uint64_t start=ticks(s);
    while (ticks(s)-start<65000) snes_runCycles(s,96);
    while (ticks(s)-start<65536) {
        assert(!(snes_read(s,0xbf38fd)&128));
        assert(d->bus.bridge.boot==65536-(ticks(s)-start));
        snes_runCycles(s,2);
    }
    assert(snes_read(s,0x3804)==128);
    snes_write(s,0x803803,0x9a);
    assert(snes_read(s,0x3804)==136);
    snes_runCycles(s,100);
    assert(snes_read(s,0x3804)==133 && snes_read(s,0x3801)==0xc0);
    assert(!snes_read(s,0x3802) && snes_read(s,0x3804)==128);
    st018_write(&d->bus,0x40000020,true,100);
    st018_write(&d->bus,0x4000002c,true,0);
    start=ticks(s);
    for(unsigned i=0;i<55;i++) {
        snes_runCycles(s,2);
        cart_sync(s->cart);
        uint64_t elapsed=ticks(s)-start;
        assert(d->bus.bridge.timer==(elapsed<100 ? 100-elapsed : 0));
    }
    d->bus.ram[100]=88;
    snes_write(s,0x700000,1);
    snes_write(s,0x701000,2);
    snes_write(s,0x3804,1);
    assert(!d->cpu.fill && !d->bus.bridge.status && d->bus.ram[100]==88);
    assert(snes_read(s,0xf08000)==1 && snes_read(s,0xff9000)==2);
    assert(!s->cart->irq && s->cartEvent==UINT64_MAX);
    printf("ST018 PAL=%u batch=%u clock checks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
