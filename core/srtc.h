#ifndef RIPPLE_SRTC_H
#define RIPPLE_SRTC_H
#include "snes.h"

typedef struct {
    uint8_t reg[13], mode, index;
    uint8_t initialized;
    uint32_t phase;
    uint64_t last;
} SharpRtc;

void srtc_advance(SharpRtc *, uint32_t);
void srtc_sync(Cart *);
bool srtc_digits(const uint8_t *);
bool srtc_valid_state(const uint8_t *, unsigned, bool);

const CartDevice *srtc_board(const uint8_t *, unsigned, unsigned);

#endif
