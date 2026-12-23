#ifndef RIPPLE_ST018_H
#define RIPPLE_ST018_H
#include "snes.h"
#if ST018_STAGE >= 136
#include "st018_bus.h"
typedef struct { St018Bus bus; } St018;
#endif
const CartDevice *st018_board(const uint8_t *, unsigned, unsigned);
#endif
