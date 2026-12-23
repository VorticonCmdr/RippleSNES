#include "spc7110.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }

static Snes *board(unsigned size) {
    unsigned length = (size+1)<<20;
    uint8_t *rom = calloc(1,length), *h = rom+0xffc0;
    h[21]=0x3a; h[22]=size==4 ? 0xf9 : 0xf5;
    h[23]=size==4 ? 13 : 11; h[24]=3;
    h[28]=h[29]=255; h[61]=128;
    rom[0x100000]=2;
    rom[0x100003]=4;
    for (unsigned i=4;i<65536;i++) rom[0x100000+i]=(i*191)^(i>>3);
    Snes *s = snes_init();
    assert(snes_loadRom(s,rom,length) && s->cart->type==10);
    free(rom);
    return s;
}

static unsigned get(Snes *s, unsigned a, unsigned n) {
    unsigned value = 0;
    for (unsigned i=0;i<n;i++) value |= (unsigned)snes_read(s,a+i)<<(8*i);
    return value;
}

static void put(Snes *s, unsigned a, unsigned v, unsigned n) {
    for (unsigned i=0;i<n;i++) snes_write(s,a+i,v>>(8*i));
}

static void arithmetic(Snes *s) {
    snes_reset(s,true);
    put(s,0x4820,0xffff,2);
    put(s,0x4824,0xffff,2);
    snes_runCycles(s,28);
    assert(get(s,0x482f,1)==129 && !get(s,0x4828,4));
    snes_runCycles(s,2);
    assert(get(s,0x482f,1)==1 && get(s,0x4828,4)==0xfffe0001);
    put(s,0x482e,1,1);
    put(s,0x4820,0x80000000,4);
    put(s,0x4826,0xffff,2);
    snes_runCycles(s,38);
    assert(get(s,0x482f,1)==129 && get(s,0x4828,4)==0xfffe0001);
    snes_runCycles(s,2);
    assert(get(s,0x482f,1)==1 && get(s,0x4828,4)==0x80000000 && !get(s,0x482c,2));
    put(s,0x4824,2,2);
    snes_runCycles(s,12);
    put(s,0x4820,0x1234,2);
    put(s,0x4826,0,2);
    put(s,0x4820,0,2);
    snes_runCycles(s,38);
    assert(get(s,0x4828,4)==0x80000000);
    snes_runCycles(s,2);
    assert(!get(s,0x4828,4) && get(s,0x482c,2)==0x1234);
    put(s,0x4825,1,1);
    snes_reset(s,false);
    snes_runCycles(s,50);
    assert(!get(s,0x482f,1) && !get(s,0x482c,2) && s->cartEvent==UINT64_MAX);
}

#if SPC7110 >= 72
static void start(Snes *s) {
    put(s,0x4804,0,1);
    put(s,0x4809,4096,2);
    put(s,0x4806,0,1);
}

static uint64_t transfer(Snes *s, unsigned hdma, unsigned source, uint8_t *bytes) {
    snes_reset(s,true);
    snes_runCycles(s,256);
    snes_cpuIdle(s,false);
    start(s);
    put(s,0x4824,3,2);
    snes_runCycles(s,18);
    assert(!get(s,0x480c,1) && get(s,0x482f,1)==129);
    snes_runCycles(s,2);
    assert(get(s,0x480c,1)==128 && get(s,0x482f,1)==129);
    snes_runCycles(s,10);
    assert(get(s,0x482f,1)==1);
    put(s,0x2115,128,1);
    put(s,0x2116,0,2);
    put(s,0x4300,0x1809,2);
    put(s,0x4302,source,3);
    put(s,0x4305,4096,2);
    snes_write(s, 0x4207, 160);
    snes_write(s, 0x4208, 0);
    snes_write(s, 0x4200, 0x10);
    if (hdma) {
        snes_write(s, 0x420c, hdma);
        DmaChannel *q = &s->dma->channel[hdma == 2];
        q->repCount = 0x7f;
        q->doTransfer = hdma == 2;
        if (hdma == 2) {
            snes_write(s, 0x4310, 0);
            snes_write(s, 0x4311, 0x80);
            q->aBank = 0;
            q->tableAdr = 0x4800;
            snes_write(s, 0x2181, 0);
            snes_write(s, 0x2182, 0);
            snes_write(s, 0x2183, 0);
        }
    }
    snes_write(s, 0x420b, 1);
    snes_cpuIdle(s, false);
    snes_cpuIdle(s, false);
    unsigned left = s->dma->channel[0].size;
    assert(s->inIrq);
    if (hdma==1) assert(left && left<4096);
    else assert(!left && s->vPos>=24);
    unsigned used = (4096-get(s,0x4809,2))&65535;
    if (hdma==2) {
        assert(used==4097);
        // Channel 1 consumed a single byte in the middle of channel 0.
        uint8_t *actual = (uint8_t *)s->ppu->vram;
        unsigned i=0;
        while (i<4096 && actual[i]==bytes[i]) ++i;
        assert(i && i<4096 && bytes[i]==s->ram[0]);
        assert(!memcmp(actual+i,bytes+i+1,4096-i));
    } else {
        // HDMA samples its table even without a transfer. In bank $50
        // that dummy read consumes one more stream byte.
        bool dummy = hdma==1 && source>65535;
        assert(used==4096-left+dummy);
        unsigned count = 4096-left;
        assert(!memcmp(s->ppu->vram,bytes,count-dummy));
        if (dummy) assert(((uint8_t *)s->ppu->vram)[count-1]==bytes[count]);
    }
    assert(get(s,0x50ffff,1)==bytes[used]);
    return s->cycles;
}

static void transfers(Snes *s) {
    uint8_t bytes[4098];
    snes_reset(s,true);
    start(s);
    snes_runCycles(s,20);
    for (unsigned i=0;i<sizeof bytes;i++) bytes[i]=snes_read(s,0x4800);
    uint64_t cycles[3];
    for (unsigned i=0;i<2;i++) {
        fast=i;
        for (unsigned h=0;h<3;h++) {
            uint64_t end = transfer(s,h,0x4800,bytes);
            if (!i) cycles[h]=end;
            assert(cycles[h]==end && end==transfer(s,h,0x50beef,bytes));
        }
    }
    assert(cycles[1]<cycles[0] && cycles[0]<cycles[2]);
    printf("DMA clocks %llu / cancelled %llu / HDMA %llu\n",cycles[0],cycles[1],cycles[2]);
}
#endif

#if SPC7110 >= 75
static void pending(Snes *s) {
    snes_reset(s,true);
    put(s,0x4840,1,1);
    put(s,0x4841,12,1);
    snes_runCycles(s,82);
    put(s,0x4841,6,1);
    put(s,0x4820,6,2);
    put(s,0x4824,7,2);
    start(s);
    snes_runCycles(s,18);
    unsigned n = snes_saveState(s,NULL);
    uint8_t *save = malloc(n);
    assert(snes_saveState(s,save)==n && spc_valid_state(save,n,s->cart));
    for (unsigned pass=0;pass<2;pass++) {
        assert(!get(s,0x480c,1) && get(s,0x482f,1)==129 && !get(s,0x4842,1));
        snes_runCycles(s,2);
        assert(get(s,0x480c,1)==128 && !get(s,0x4828,4));
        snes_runCycles(s,10);
        assert(get(s,0x4828,4)==42 && !get(s,0x4842,1));
        snes_runCycles(s,52);
        assert(get(s,0x4842,1)==128 && get(s,0x4841,1)==1);
        snes_reset(s,true);
        assert(snes_loadState(s,save,n));
    }
    free(save);
}
#endif

int main(void) {
    Snes *s = board(1);
    arithmetic(s);
    fast = true;
    arithmetic(s);
#if SPC7110 >= 72
    transfers(s);
#endif
    snes_free(s);
#if SPC7110 >= 75
    s=board(4);
    pending(s);
    snes_free(s);
#endif
    puts("SPC7110 native checks passed");
}
