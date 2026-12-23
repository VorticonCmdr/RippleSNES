#ifndef RIPPLE_DSP2_H
#define RIPPLE_DSP2_H
#include "snes.h"

bool dsp2_valid_state(const uint8_t *, unsigned);
const CartDevice *dsp2_board(const uint8_t *, unsigned, unsigned);
#endif
