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

int main(void) {
    Snes *s = board(1);
    arithmetic(s);
    fast = true;
    arithmetic(s);
    snes_free(s);
    puts("SPC7110 native checks passed");
}
