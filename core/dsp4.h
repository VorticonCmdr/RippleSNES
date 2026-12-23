#ifndef RIPPLE_DSP4_H
#define RIPPLE_DSP4_H
#include "snes.h"
const CartDevice *dsp4_board(const uint8_t *, unsigned, unsigned);
bool dsp4_valid_state(const uint8_t *, unsigned);
#endif
