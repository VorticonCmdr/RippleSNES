#ifndef RIPPLE_SRTC_H
#define RIPPLE_SRTC_H
#include "snes.h"

typedef struct {
    uint8_t reg[13], mode, index;
} SharpRtc;

const CartDevice *srtc_board(const uint8_t *, unsigned, unsigned);

#endif
