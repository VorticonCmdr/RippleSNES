#include "obc1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static void check(bool pal, bool batch) {
    fast=batch;
    unsigned length=1<<21;
    uint8_t *rom=calloc(1,length), *h=rom+0x7fc0;
    h[21]=48; h[22]=37; h[23]=11; h[24]=3; h[25]=pal?2:1;
    h[28]=h[29]=255; h[61]=128;
    rom[0]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==13);
    free(rom);
    snes_runCycles(s,64);
    for (unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for (unsigned i=0;i<3;i++) {
            uint64_t start=s->cycles;
            snes_cpuRead(s,i==0?0x008000:i==1?0x808000:0xbf6000);
            assert(s->cycles-start==(i==1 && mode ? 6 : 8));
        }
    }
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("OBC-1 PAL=%u batch=%u FastROM and I/O clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
