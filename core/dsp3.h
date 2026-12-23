#ifndef RIPPLE_DSP3_H
#define RIPPLE_DSP3_H
#include "snes.h"
const CartDevice *dsp3_board(const uint8_t *, unsigned, unsigned);
bool dsp3_valid_state(const uint8_t *, unsigned);
#endif
