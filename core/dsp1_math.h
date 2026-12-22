#ifndef RIPPLE_DSP1_MATH_H
#define RIPPLE_DSP1_MATH_H

#include "dsp1.h"

// Round toward minus infinity without relying on right shifts of negatives.
static inline int32_t down(int32_t value, unsigned bits) {
    return value < 0 ? -1 - ((-1 - value) >> bits) : value >> bits;
}

static inline int32_t q15(int32_t x, int32_t y) {
    return down(x * y, 15);
}

void dsp1_components(int32_t angle, int32_t *sine, int32_t *cosine);
void dsp1_inverse(int32_t x, int32_t exponent, uint16_t *out);
int32_t dsp1_normalize_product(uint32_t sum, unsigned *shifts);

#endif
