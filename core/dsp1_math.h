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

// Normalize a signed word to one sign bit, carrying the change of scale
// into the caller's exponent. Zero is also bounded to fifteen shifts.
static inline int32_t normalize(uint16_t word, int32_t *power) {
    int32_t v = dsp1_signed(word);
    for (unsigned i = 0; i < 15 && v >= -16384 && v < 16384; ++i) {
        v *= 2;
        --*power;
    }
    return v;
}

static inline int32_t truncate_q15(int32_t value, int32_t power) {
    if (!value || power < -15) return 0;
    if (power > 0) return value < 0 ? -32767 : 32767;
    return down(value, -power);
}

static inline int32_t scaled(uint16_t word, int32_t power) {
    int32_t value = normalize(word, &power);
    return truncate_q15(value, power);
}

void dsp1_components(int32_t angle, int32_t *sine, int32_t *cosine);
void dsp1_inverse(int32_t x, int32_t exponent, uint16_t *out);
int32_t dsp1_normalize_product(uint32_t sum, unsigned *shifts);

#endif
