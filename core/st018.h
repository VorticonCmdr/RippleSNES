#ifndef RIPPLE_ST018_H
#define RIPPLE_ST018_H
#include "snes.h"
#if ST018_STAGE >= 136
#include "arm6.h"
typedef struct {
    St018Bus bus;
    Arm6 cpu;
    uint64_t last;
    uint32_t phase;
} St018;
bool st018_valid_state(const uint8_t *, unsigned, const Cart *);
#endif
const CartDevice *st018_board(const uint8_t *, unsigned, unsigned);
#endif
