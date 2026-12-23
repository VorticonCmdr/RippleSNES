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
static void remap(Snes *s) {
    Bsx *d=s->cart->deviceState;
    for(unsigned i=0;i<32;i++) d->flash[0x8000+i]=i+1;
    snes_write(s,0x075fff,0);
    snes_write(s,0x0e5000,0);
    for(unsigned pass=0;pass<2;pass++) {
        if (pass) snes_write(s,0x0e5fff,0x80);
        assert(snes_read(s,0x075000)==(pass?0:128));
        assert(snes_cpuRead(s,0x8000)==(pass?1:0x78));
        assert(snes_read(s,0x808000)==0x78);
        // DMA from the switchable window to WRAM.
        snes_write(s,0x2181,0); snes_write(s,0x2182,0); snes_write(s,0x2183,0);
        snes_write(s,0x4300,0); snes_write(s,0x4301,0x80);
        snes_write(s,0x4302,0); snes_write(s,0x4303,0x80); snes_write(s,0x4304,0);
        snes_write(s,0x4305,32); snes_write(s,0x4306,0);
        snes_write(s,0x420b,1);
        snes_cpuIdle(s,false); snes_cpuIdle(s,false);
        assert(s->ram[0]==(pass?1:0x78) && s->ram[31]==(pass?32:0));
        snes_write(s,0x420c,2);
        snes_write(s,0x4310,0);
        snes_write(s,0x4311,0x80);
        DmaChannel *q=&s->dma->channel[1];
        q->repCount=127; q->doTransfer=true; q->aBank=0; q->tableAdr=0x8000;
        s->dma->hdmaRunRequested=true;
        snes_cpuIdle(s,false);
        assert(s->ram[32]==(pass?1:0x78));
        snes_write(s,0x420c,0);
    }
    snes_reset(s,true);
}
static void erase(Snes *s) {
    Bsx *d=s->cart->deviceState;
    d->flash[65535]=71;
    d->flash[65536]=22;
    snes_write(s,0xc00000,0x90);
    assert(snes_read(s,0xc00000)==255);
    snes_write(s,0x0c5000,128);
    snes_write(s,0x0d5000,128);
    snes_write(s,0x0e5000,128);
    snes_write(s,0xc00000,0x90);
    assert(snes_read(s,0xc00000)==0xb0);
    for(unsigned pass=0;pass<2;pass++) {
        snes_write(s,0xc00000,0x20);
        snes_write(s,0xc0ffff,0xd0);
        uint64_t end=s->cartEvent;
        assert(end==s->cycles+6443182 && !snes_read(s,0xc00000));
        while(s->cycles<end-2) snes_runCycles(s,2);
        assert(!snes_read(s,0xc00000) && d->flash[65535]==71);
        if (!pass) {
            snes_reset(s,true);
            assert(s->cartEvent==UINT64_MAX && snes_read(s,0xc0ffff)==71);
            snes_write(s,0x0c5000,128); snes_write(s,0x0d5000,128); snes_write(s,0x0e5000,128);
        }
    }
    snes_runCycles(s,2);
    assert(snes_read(s,0xc00000)==128 && d->flash[65535]==255 && d->flash[65536]==22);
    assert(s->cartEvent==UINT64_MAX);
}
static void receiver(Snes *s) {
    Bsx *d=s->cart->deviceState;
    s->openBus=0x5a;
    assert(snes_read(s,0x218a)==0x5a);
    d->receiver=1;
    snes_write(s,0x218b,1); snes_write(s,0x218c,1);
    assert(!snes_read(s,0x218a));
    d->receiver=2;
    snes_write(s,0x802188,1);
    assert(snes_read(s,0x218a)==2 && snes_read(s,0x218b)==16);
    snes_write(s,0x4300,0x80); snes_write(s,0x4301,0x8c);
    snes_write(s,0x4302,0); snes_write(s,0x4303,0); snes_write(s,0x4304,0x7e);
    snes_write(s,0x4305,22); snes_write(s,0x4306,0);
    snes_write(s,0x420b,1);
    snes_cpuIdle(s,false); snes_cpuIdle(s,false);
    for(unsigned i=0;i<22;i++) assert(s->ram[i]==64+i);
    assert(snes_read(s,0x218b)==128 && snes_read(s,0x218d)==144 && !snes_read(s,0x218d));
    snes_write(s,0x2191,1); snes_write(s,0x2192,1);
    d->seed=86399;
    uint8_t packet[23];
    for(unsigned i=0;i<23;i++) {
        if (i==6) snes_runCycles(s,21477274);
        packet[i]=snes_read(s,0x2192);
    }
    assert(packet[10]==59 && packet[12]==23 && packet[14]==1);
    for(unsigned i=0;i<23;i++) packet[i]=snes_read(s,0x2192);
    assert(packet[10]==0 && packet[12]==0 && packet[14]==2);
}
int main(void) {
    for(int i=0;i<2;i++) {
        fast=i;
        Snes *s=machine();
        boot(s);
        remap(s);
        erase(s);
        receiver(s);
        snes_free(s);
        printf("BS-X clock mode %d passed\n",i);
    }
}
