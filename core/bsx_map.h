// MCC decoding, based on ares/sfc/coprocessor/mcc (ares.license.txt).
// Input is a 24-bit A-bus address after internal SNES decoding.
#ifndef RIPPLE_BSX_MAP_H
#define RIPPLE_BSX_MAP_H
#include <stdint.h>
enum { MCC_NONE, MCC_ROM, MCC_PSRAM, MCC_PACK, MCC_SAVE, MCC_PORT };
enum { MCC_RESET=0x0bec };
typedef struct { uint16_t active, pending; } Mcc;
typedef struct { unsigned owner, offset; } Window;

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
    if (!hi && b>=32 && b<64 && a<0x8000)
        return (Window){MCC_PSRAM,(b<<13)|(a&8191)};
    if (b>=0x70 && b<0x78)
        return (Window){MCC_PSRAM,address&0x7ffff};
    return none;
}
#endif
