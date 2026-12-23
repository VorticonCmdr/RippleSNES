#include "obc1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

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
#if OBC1 >= 98
    unsigned mapped=0;
    for (unsigned i=0;i<2048;i++) {
        unsigned bank=i>>3, address=(i&7)<<13;
        const BusPage *page=s->cart->pages+i;
        if ((bank&126)==126 || (!(bank&64) && !address)) continue; // WRAM
        assert(!page->write);
        if ((bank&64) || address<32768) {
            assert(!page->read);
            continue;
        }
        mapped++;
        assert(page->mask==8191 && page->read);
        for (unsigned j=0;j<=8191;j+=8191) {
            unsigned offset=((bank&63)<<15)+(address&32767)+j;
            assert(page->read+j==s->cart->rom+offset);
            assert(page->read[j]==s->cart->device->read(s->cart,bank,address+j));
        }
    }
    assert(mapped==512);
#endif
    snes_runCycles(s,64);
    for (unsigned mode=0;mode<2;mode++) {
        snes_write(s,0x420d,mode);
        for (unsigned i=0;i<3;i++) {
            uint64_t start=s->cycles;
            snes_cpuRead(s,i==0?0x008000:i==1?0x808000:0xbf6000);
            assert(s->cycles-start==(i==1 && mode ? 6 : 8));
        }
    }
#if OBC1 >= 93
    Input *p=s->input2;
    p->type=SCOPE_DEVICE;
    scope_sample(&p->scope,0x40708080);
    scope_sample(&p->scope,0x40708000);
    input_latch(p,true);
    input_latch(p,true);
    assert(input_read(p)==1 && input_read(p)==1);
    input_latch(p,false);
    assert(input_read(p)==1 && input_read(p)==0);
    input_latch(p,true);
    input_latch(p,false);
    for (unsigned i=0;i<32;i++) assert(input_read(p)==(i>=8));
#endif
#if OBC1 >= 94
    for (unsigned blocked=0;blocked<3;blocked++) {
        s->hPos=1106; s->vPos=105; s->clockEvent=0;
        s->ppu->forcedBlank=blocked==2;
        s->inVblank=false;
        s->inIrq=s->irqCondition=false;
        s->hIrqEnabled=true;
        s->hTimer=295;
        s->ioPort=blocked==1 ? 127 : 255;
        s->ppu->countersLatched=false;
        s->cartEvent=s->cycles+76;
        scope_sample(&p->scope,0x4070ffa0);
        snes_runCycles(s,74);
        assert(s->hPos==1180 && !s->inIrq && !s->ppu->countersLatched);
        assert(snes_read(s,0x4213)==s->ioPort);
        snes_runCycles(s,2);
        assert(s->inIrq && s->cartEvent==UINT64_MAX && !p->scope.armed);
        assert(s->ppu->countersLatched==!blocked);
        if (!blocked) {
            assert(snes_read(s,0x4213)==127);
            assert(snes_read(s,0x213f)&64);
            snes_read(s,0x2137);
            snes_write(s,0x4201,127);
            snes_write(s,0x4201,255);
            assert(s->ppu->countersLatched && snes_read(s,0x213c)==39);
        }
        snes_runCycles(s,2);
        assert(snes_read(s,0x4213)==s->ioPort);
        if (!blocked) {
            assert(snes_read(s,0x213f)&64);
            assert(snes_read(s,0x213c)==39 && (snes_read(s,0x213c)&1));
            assert(snes_read(s,0x213d)==105 && !(snes_read(s,0x213d)&1));
            assert(!(snes_read(s,0x213f)&64));
            snes_write(s,0x4201,127);
            assert(s->ppu->hCount==296 && s->ppu->countersLatched);
        }
    }
#endif
    assert(s->cartEvent==UINT64_MAX && !s->cart->irq);
    printf("OBC-1 PAL=%u batch=%u FastROM and I/O clocks passed\n",pal,batch);
    snes_free(s);
}
int main(void) {
    for (unsigned i=0;i<4;i++) check(i&1,i>>1);
#if OBC1 >= 92
    unsigned n=1<<21;
    uint8_t *rom=malloc(n);
    assert(fread(rom,1,n,stdin)==n);
    for (int batch=0;batch<=1;batch++) {
        fast=batch;
        Snes *s=snes_init();
        assert(snes_loadRom(s,rom,n));
        for (int i=0;i<6;i++) snes_runFrame(s);
        assert(!memcmp(s->ram+16,s->cart->ram+0x1c00,544));
        assert(!memcmp(s->ram+560,s->cart->ram+0x1800,544));
        assert(!memcmp(s->ppu->oam,s->ram+560,512));
        assert(!memcmp(s->ppu->highOam,s->ram+1072,32));
        assert(!memcmp(s->ram+1104,(uint8_t[]){0,252,72,2,48,24,1,2,0},9));
        printf("OAM clocks %llu\n",(unsigned long long)s->cycles);
        snes_free(s);
    }
    free(rom);
#endif
}
