#ifndef RIPPLE_BSX_H
#define RIPPLE_BSX_H
#include "snes.h"
#include "bsx_map.h"
#include "bsx_receiver.h"
#include "bsx_flash.h"
enum { BSX_SIZE=1<<20, BSX_PSRAM=1<<19, BSX_SRAM=32768, BSX_ID=32 };
typedef struct {
#if BSX_STAGE >= 154 && defined(BUS_MAP)
    uint16_t mapped[2048], count;
#endif
    uint64_t deadline;
    Receiver radio;
    PackInfo info;
    PackIO io;
    Mcc map;
    uint8_t identity[BSX_ID];
    uint32_t inserted, receiver, seed;
    uint8_t psram[BSX_PSRAM], flash[BSX_SIZE];
} Bsx;
bool bsx_valid_state(const uint8_t *,unsigned,const Cart *);
bool bsx_mount(Snes *, uint8_t *, unsigned, unsigned, unsigned, unsigned);
#endif
