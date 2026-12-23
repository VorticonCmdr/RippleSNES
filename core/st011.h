#ifndef RIPPLE_ST011_H
#define RIPPLE_ST011_H
#include "snes.h"
#if ST011_STAGE >= 126
#include "upd96050.h"
typedef struct {
    UpdRom rom;
    UpdCpu cpu;
    uint8_t identity[32];
} St011;
#endif
const CartDevice *st011_board(const uint8_t *, unsigned, unsigned);
#endif
