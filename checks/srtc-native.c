#include "srtc.h"
#include "rtc_time.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static void check(bool pal, bool batch) {
    fast=batch;
    unsigned length=0x500000;
    uint8_t *rom=calloc(1,length), *h=rom+0x40ffc0;
    h[21]=0x35; h[22]=0x55; h[23]=13; h[24]=3; h[25]=pal?2:0;
    h[28]=h[29]=255; h[61]=128;
    rom[0x408000]=0x78;
    Snes *s=snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==11);
    free(rom);
    SharpRtc *r=s->cart->deviceState;
    const uint8_t set[]={14,0,9,5,9,5,3,2,1,3,12,9,9,9,13};
    for (unsigned i=0;i<sizeof set;i++) snes_write(s,0x2801,set[i]);
    assert(snes_read(s,0x2800)==15);
    r->phase=rtc_rate(pal)-(pal?1:11)*1024;
    r->last=s->cycles;
    snes_runCycles(s,982); // Includes 40 master clocks of DRAM refresh.
    assert(snes_read(s,0x2800)==9);
    snes_runCycles(s,2);
    assert(snes_read(s,0x2800)==0);
    const uint8_t expected[13]={[6]=1,[8]=1,[11]=10,[12]=6};
    assert(!memcmp(expected,r->reg,13) && r->phase==0);
    printf("PAL=%u batch=%u tick at %llu\n",pal,batch,(unsigned long long)r->last);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
}
