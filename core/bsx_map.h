// MCC decoding, based on ares/sfc/coprocessor/mcc (ares.license.txt).
// Input is a 24-bit A-bus address after internal SNES decoding.
#ifndef RIPPLE_BSX_MAP_H
#define RIPPLE_BSX_MAP_H
#include <stdint.h>
enum { MCC_NONE, MCC_ROM, MCC_PSRAM, MCC_PACK, MCC_SAVE, MCC_PORT };
enum { MCC_RESET=0x0bec };
typedef struct { uint16_t active, pending; } Mcc;
typedef struct { unsigned owner, offset; } Window;

static inline void mcc_write(Mcc *m,unsigned port,uint8_t v) {
    if (port==14) {
        if (v&128) m->active=m->pending;
    } else if (port>=1 && port<=13) {
        unsigned mask=1u<<port;
        m->pending=(m->pending&~mask)|((v&128)?mask:0);
        if (port==1) m->active=(m->active&~mask)|(m->pending&mask);
    }
}

static inline Window mcc_window(uint16_t r, unsigned address) {
    unsigned bank=address>>16, a=address&65535, b=bank&127, hi=bank>>7;
    Window none={MCC_NONE,0};
    if (bank==126 || bank==127) return none;
    if (bank<24 && a>>12==5) {
        if (bank<16) return (Window){MCC_PORT,bank};
        return (Window){MCC_SAVE,((bank-16)<<12)|(a&4095)};
    }
    if (b<64 && a<0x6000) return none;
    if (b<64 && a>=0x8000 && (r&(128u<<hi)))
        return (Window){MCC_ROM,((b&31)<<15)|(a&32767)};

    unsigned mode=(r>>2)&1, pos=(r>>5)&3;
    unsigned linear=mode?address:((b<<15)|(a&32767));
    if (r&(8u<<hi)) {
        if (mode && b>=32 && b<64 && a<0x8000)
            return (Window){MCC_PSRAM,(b<<13)|(a&8191)};
        if (mode ? ((b&63)>>3)==2*pos && (b>=64 || a>=0x8000)
                 : (b>>4==2*pos && (b>=64 || a>=0x8000)) || (b>=112 && a<0x8000))
            return (Window){MCC_PSRAM,linear&0x7ffff};
    }
    if (b<64 && a<0x8000) return none;
    // Unpopulated expansion memory still claims its window.
    if (r&(512u<<hi)) {
        unsigned ex=(r>>11)&1;
        if (mode ? ((b&63)>>4)==2*ex : (b>>5)==2*ex) return none;
    }
    return (Window){MCC_PACK,linear&0xfffff};
}
#endif
