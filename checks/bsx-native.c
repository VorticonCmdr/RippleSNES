#include "bsx.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool fast;
bool clock_candidate(const Snes *s) { (void)s; return fast; }
static Snes *machine(void) {
    uint8_t *input=calloc(1,2*BSX_SIZE+37);
    input[0x7ffd]=128;
    input[0]=0x78;
    memset(input+BSX_SIZE,255,BSX_SIZE);
    Snes *s=snes_init();
    assert(bsx_mount(s,input,BSX_SIZE,BSX_SIZE,0,0));
    free(input);
    return s;
}
static void boot(Snes *s) {
    Cart *c=s->cart;
    assert(snes_read(s,0xfffd)==128 && snes_read(s,0x808000)==0x78);
    snes_write(s,0x8000,33);
    assert(snes_read(s,0x208000)==0x78);
    for(unsigned b=0;b<8;b++) {
        snes_write(s,0x105000+(b<<16),b+1);
        snes_write(s,0x105fff+(b<<16),b+17);
    }
    snes_write(s,0x700000,99);
    snes_write(s,0x77ffff,21);
    assert(snes_read(s,0x3f7fff)==21);
    snes_write(s,0x7e5000,44);
    assert(snes_read(s,0x7e5000)==44);
    for(unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for(unsigned i=0;i<4;i++) {
            uint64_t before=s->cycles;
            snes_cpuRead(s,(unsigned[]){0x8000,0x808000,0x025000,0x105000}[i]);
            assert(s->cycles-before==(i>=2 || (i==1 && mode)?6:8));
        }
    }
    snes_reset(s,true);
    assert(!c->irq && s->cartEvent==UINT64_MAX);
    assert(snes_read(s,0x700000)==99 && snes_read(s,0x77ffff)==21);
    for(unsigned b=0;b<8;b++) {
        assert(snes_read(s,0x105000+(b<<16))==b+1);
        assert(snes_read(s,0x105fff+(b<<16))==b+17);
    }
}
int main(void) {
    for(int i=0;i<2;i++) {
        fast=i;
        Snes *s=machine();
        boot(s);
        snes_free(s);
        printf("BS-X clock mode %d passed\n",i);
    }
}
