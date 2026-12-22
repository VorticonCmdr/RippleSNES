// DSP-1B fixed-point commands. See docs/g37.md for derivations and limits.
#include "dsp1.h"
#include "dsp1_tables.h"

// Round toward minus infinity without relying on right shifts of negatives.
static int32_t down(int32_t value, unsigned bits) {
    return value < 0 ? -1 - ((-1 - value) >> bits) : value >> bits;
}

static int32_t q15(int32_t x, int32_t y) {
    return down(x * y, 15);
}

static int32_t seed(unsigned bucket) {
    // Nearest integer to 2^29 / (128 * bucket).
    return (4194304 + bucket / 2) / bucket;
}

static void inverse(int32_t x, int32_t exponent, uint16_t *out) {
    if (!x) {
        out[0] = 32767;
        out[1] = 47;
        return;
    }
    int32_t magnitude = x < 0 ? -x : x;
    if (magnitude > 32767) magnitude = 32767;
    int32_t power = 1 - exponent;
    while (magnitude < 16384) {
        magnitude *= 2;
        ++power;
    }

    // Exact powers of two need different signs at the positive Q15 limit.
    int32_t result;
    if (magnitude == 16384) {
        result = x < 0 ? -16384 : 32767;
        if (x < 0) ++power;
    } else {
        int32_t estimate = seed(magnitude / 128);
        for (unsigned pass = 0; pass < 2; ++pass) {
            int32_t error = 32768 - q15(magnitude, estimate);
            estimate = 2 * q15(estimate, error);
        }
        result = x < 0 ? -estimate : estimate;
    }
    out[0] = result;
    out[1] = power;
}

static void components(int32_t angle, int32_t *sine, int32_t *cosine) {
    if (angle == -32768) {
        *sine = 0;
        *cosine = -32768;
        return;
    }
    unsigned phase = angle < 0 ? -angle : angle;
    unsigned step = phase >> 8;
    int32_t s = quarter[step > 64 ? 128 - step : step];
    int32_t c = step > 64 ? -quarter[step - 64] : quarter[64 - step];
    // First-order correction. The rational approximation to pi matters
    // for remainder 113 and 226. Round each product before combining.
    int32_t delta = (phase & 255) * 355 / 113;
    int32_t y = s + q15(c, delta);
    int32_t x = c - q15(s, delta);
    if (y > 32767) y = 32767;
    *sine = angle < 0 ? -y : y;
    *cosine = x < -32768 ? -32767 : x;
}

static int32_t knot(int32_t position) {
    // A wrapped negative accumulator reaches reciprocal values below the
    // normal square-root grid. Position is always between -64 and +64.
    return position < 16 ? seed(240 + position) : roots[position - 16];
}

static uint16_t distance(uint32_t sum) {
    // Normalize the signed 31-bit accumulator, counting redundant sign bits.
    uint32_t bits = sum & 0x7fffffff;
    if (!bits) return 0;
    uint32_t magnitude = bits & 0x40000000 ? bits ^ 0x7fffffff : bits;
    unsigned shift = 0;
    while (shift < 30 && magnitude < 0x20000000) {
        magnitude <<= 1;
        ++shift;
    }
    // At shift four, the observed result drops the low-word contribution.
    if (shift == 4) bits &= ~0x7fffu;
    int32_t mantissa = dsp1_signed((bits << shift) >> 15);
    if (shift & 1) mantissa = down(mantissa, 1);
    int32_t position = down(mantissa, 9);
    int32_t fraction = mantissa - 512 * position;
    int32_t a = knot(position), b = knot(position + 1);
    return (a + down((b - a) * fraction, 9)) >> (shift / 2);
}

bool dsp1_math(Dsp1 *d, unsigned op) {
    int32_t x = dsp1_signed(d->input[0]), y = dsp1_signed(d->input[1]);
    int32_t z = dsp1_signed(d->input[2]);
    switch (op) {
        case 0x10:
            inverse(x, y, d->output);
            return true;
        case 0x04: case 0x0c: {
            int32_t s, c;
            components(x, &s, &c);
            if (op == 0x04) {
                d->output[0] = q15(y, s);
                d->output[1] = q15(y, c);
            } else {
                d->output[0] = q15(y, c) + q15(z, s);
                d->output[1] = q15(z, c) - q15(y, s);
            }
            return true;
        }
        case 0x18: case 0x28: {
            uint32_t sum = (uint32_t)(x * x) + (uint32_t)(y * y) + (uint32_t)(z * z);
            if (op == 0x28) d->output[0] = distance(sum);
            else {
                int32_t radius = dsp1_signed(d->input[3]);
                d->output[0] = ((sum - (uint32_t)(radius * radius)) >> 15) + (d->command == 0x38);
            }
            return true;
        }
        default: return false;
    }
}
