#ifndef RIPPLE_ST010_H
#define RIPPLE_ST010_H
#include "snes.h"
const CartDevice *st010_board(const uint8_t *, unsigned, unsigned);
bool st010_valid_state(const uint8_t *, unsigned);
#endif
