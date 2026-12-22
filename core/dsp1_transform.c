// Fixed-point rotations and persistent attitude banks. See docs/g38.md.
#include "dsp1_math.h"

typedef struct { int32_t s, c; } Angle;

static Angle angle(uint16_t word) {
    Angle a;
    dsp1_components(dsp1_signed(word), &a.s, &a.c);
    return a;
}

// Rows are forward, left and up. Group the products by column so each
// scale and rotation is quantized in the order used by the command.
static void attitude(uint16_t *m, const uint16_t *in) {
    int32_t scale = down(dsp1_signed(in[0]), 1);
    Angle z = angle(in[1]), y = angle(in[2]), x = angle(in[3]);
    int32_t heading[] = {q15(scale, z.c), q15(scale, z.s)};
    for (unsigned col = 0; col < 2; ++col) {
        int32_t along = heading[col], across = heading[1 - col];
        int32_t sign = col ? -1 : 1;
        m[col] = sign * q15(along, y.c);
        m[3 + col] = q15(across, x.c) + sign * q15(q15(along, x.s), y.s);
        m[6 + col] = q15(across, x.s) - sign * q15(q15(along, x.c), y.s);
    }
    m[2] = q15(scale, y.s);
    m[5] = -q15(q15(scale, x.s), y.c);
    m[8] = q15(q15(scale, x.c), y.c);
}

static void apply(Dsp1 *d, const uint16_t *m, unsigned op) {
    if (op == 0x0b) {
        // Scalar keeps the fractional bits until after the first row's sum.
        uint32_t full = 0;
        for (unsigned j = 0; j < 3; ++j)
            full += (uint32_t)(dsp1_signed(m[j]) * dsp1_signed(d->input[j]));
        d->output[0] = full >> 15;
        return;
    }
    // Objective uses the rows. Subjective uses the transposed matrix.
    for (unsigned i = 0; i < 3; ++i) {
        int32_t sum = 0;
        for (unsigned j = 0; j < 3; ++j) {
            unsigned index = op == 0x03 ? j * 3 + i : i * 3 + j;
            sum += q15(dsp1_signed(m[index]), dsp1_signed(d->input[j]));
        }
        d->output[i] = sum;
    }
}

static void rotate(uint16_t *a, uint16_t *b, Angle phase) {
    int32_t u = dsp1_signed(*a), v = dsp1_signed(*b);
    *a = q15(u, phase.c) + q15(v, phase.s);
    *b = q15(v, phase.c) - q15(u, phase.s);
}

// Normalize a signed word to one sign bit, carrying the change of scale
// into the caller's exponent. Zero is also bounded to fifteen shifts.
static int32_t normalize(uint16_t word, int32_t *power) {
    int32_t v = dsp1_signed(word);
    for (unsigned i = 0; i < 15 && v >= -16384 && v < 16384; ++i) {
        v *= 2;
        --*power;
    }
    return v;
}

static int32_t scaled(uint16_t word, int32_t power) {
    int32_t value = normalize(word, &power);
    if (!value || power < -15) return 0;
    if (power > 0) return value < 0 ? -32767 : 32767;
    return down(value, -power);
}

static void gyrate(const uint16_t *in, uint16_t *out) {
    // Euler update in Z, X, Y order, with local up, forward and left rates.
    Angle x = angle(in[1]), y = angle(in[2]);
    int32_t up = dsp1_signed(in[3]), forward = dsp1_signed(in[4]);
    uint16_t secant[2];
    dsp1_inverse(x.c, 0, secant);
    int32_t sec = dsp1_signed(secant[0]), power = dsp1_signed(secant[1]);
    uint32_t u = (uint32_t)(up * y.c), f = (uint32_t)(forward * y.s);
    unsigned shift;
    int32_t yaw = dsp1_normalize_product(u - f, &shift);
    out[0] = in[0] + scaled(q15(yaw, sec), power - (int32_t)shift);
    out[1] = in[1] + q15(up, y.s) + q15(forward, y.c);

    int32_t roll = dsp1_normalize_product(u + f, &shift);
    power -= (int32_t)shift;
    int32_t tangent = dsp1_signed(q15(sec, normalize(x.s, &power)));
    out[2] = in[2] + in[5] + scaled(-q15(roll, tangent), power);
}

bool dsp1_transform(Dsp1 *d, unsigned op) {
    // The $3x aliases select A. The original command survives decoding.
    unsigned bank = (d->command >> 4) % 3;
    switch (op) {
        case 0x01:
            attitude(d->matrix[bank], d->input);
            return true;
        case 0x03: case 0x0b: case 0x0d:
            apply(d, d->matrix[bank], op);
            return true;
        case 0x1c:
            for (unsigned i = 0; i < 3; ++i) d->output[i] = d->input[3 + i];
            // Rotate the XY, ZX and YZ pairs, wrapping after each plane.
            rotate(&d->output[0], &d->output[1], angle(d->input[0]));
            rotate(&d->output[2], &d->output[0], angle(d->input[1]));
            rotate(&d->output[1], &d->output[2], angle(d->input[2]));
            return true;
        case 0x14:
            gyrate(d->input, d->output);
            return true;
        default: return false;
    }
}
