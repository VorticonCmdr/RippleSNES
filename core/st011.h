#ifndef RIPPLE_ST011_H
#define RIPPLE_ST011_H
#include "snes.h"
#if ST011_STAGE >= 126
#include "upd96050.h"
typedef struct {
    UpdRom rom;
    UpdCpu cpu;
    uint64_t last;
    uint32_t phase;
    uint8_t identity[32];
} St011;
bool st011_valid_state(const uint8_t *, unsigned, const Cart *);
#endif
const CartDevice *st011_board(const uint8_t *, unsigned, unsigned);
#endif
