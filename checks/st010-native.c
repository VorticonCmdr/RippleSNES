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
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("ST010 PAL=%u batch=%u clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
