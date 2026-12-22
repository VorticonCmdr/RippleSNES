// Fixed-point camera and scanline commands. See docs/g39.md for calibration.
#include "dsp1_math.h"

static int32_t reciprocal(int32_t value, int32_t *power) {
    uint16_t pair[2];
    dsp1_inverse(dsp1_signed(value), 0, pair);
    *power = dsp1_signed(pair[1]);
    return dsp1_signed(pair[0]);
}

// Clip the ground plane without moving the actual camera. The two
// polynomial corrections use a signed quarter-turn residual in Q15.
static int32_t horizon(Dsp1Camera *c, int32_t tilt, int32_t screen, uint16_t *out) {
    static const int16_t limits[16] = {
        14516, 14519, 14522, 14526, 14528, 14532, 14535, 14538,
        14542, 14544, 14548, 14551, 14554, 14557, 14560, 14564
    };
    int32_t bound = limits[-c->heightPower];
    int32_t angle = tilt;
    if (angle > bound) angle = bound;
    if (angle <= -bound) angle = 1 - bound;
    int32_t s, co;
    dsp1_components(angle, &s, &co);
    dsp1_inverse(co, 0, c->groundSec);

    int32_t rise = q15(c->height, dsp1_signed(c->groundSec[0]));
    int32_t span = scaled(rise, c->heightPower + dsp1_signed(c->groundSec[1]));
    out[0] = 0;
    if (tilt >= bound || tilt <= -bound) {
        if (tilt == -32768) tilt = -32767;
        int32_t excess = tilt + (tilt < 0 ? bound : -bound);
        if (excess >= 0) --excess;
        int32_t u = dsp1_signed(-4 * excess - 1);
        int32_t bend = 25736 + q15(u, q15(u, 5292));
        out[0] = -q15(q15(u, bend), screen);
        int32_t square = q15(u, u);
        int32_t adjust = q15(square, 10106 + q15(square, 2598));
        co = dsp1_signed(co + q15(co, adjust));
    }
    dsp1_inverse(co, 0, c->rasterSec);
    c->offset = dsp1_signed(q15(screen, co));
    int32_t power;
    int32_t cosecant = reciprocal(s, &power);
    int32_t top = normalize(c->offset, &power);
    int32_t height = normalize(q15(top, cosecant), &power);
    if (height == -32768) {
        height = -16384;
        ++power;
    }
    out[1] = truncate_q15(-height, power);
    return q15(span, s);
}

static void configure(Dsp1Camera *c, const uint16_t *in, uint16_t *out) {
    *c = (Dsp1Camera){0};
    int32_t eye = dsp1_signed(in[3]), screen = dsp1_signed(in[4]);
    int32_t tilt = dsp1_signed(in[6]);
    dsp1_components(dsp1_signed(in[5]), &c->sine, &c->cosine);
    dsp1_components(tilt, &c->tiltSin, &c->tiltCos);
    c->normal[0] = q15(c->tiltSin, -c->sine);
    c->normal[1] = q15(c->tiltSin, c->cosine);
    c->normal[2] = q15(c->tiltCos, 32767);
    int32_t point[3];
    for (unsigned i = 0; i < 3; ++i) {
        point[i] = dsp1_signed(in[i] + q15(eye, c->normal[i]));
        c->origin[i] = dsp1_signed(point[i] - q15(screen, c->normal[i]));
    }
    c->height = normalize(point[2], &c->heightPower);
    c->lens = normalize(screen, &c->lensPower);
    int32_t travel = horizon(c, tilt, screen, out);
    c->center[0] = dsp1_signed(point[0] + q15(travel, c->sine));
    c->center[1] = dsp1_signed(point[1] - q15(travel, c->cosine));
    out[2] = c->center[0];
    out[3] = c->center[1];
}

void dsp1_camera_restore(Dsp1 *d) {
    uint16_t scratch[4];
    if (d->configured) configure(&d->camera, d->parameters, scratch);
    else d->camera = (Dsp1Camera){0};
}

static void ground(const Dsp1Camera *c, const uint16_t *in, uint16_t *out, bool raster) {
    const uint16_t *sec = raster ? c->rasterSec : c->groundSec;
    int32_t row = dsp1_signed(in[raster ? 0 : 1]);
    int32_t power;
    int32_t inv = reciprocal(c->offset + q15(row, c->tiltSin), &power);
    power += c->heightPower - (raster ? 7 : 8);
    int32_t ratio = dsp1_signed(q15(inv, c->height));
    int32_t horizontal = scaled(ratio, power);
    int32_t vertical = scaled(q15(ratio, dsp1_signed(sec[0])), power + dsp1_signed(sec[1]));
    if (raster) {
        out[0] = q15(horizontal, c->cosine);
        out[1] = q15(vertical, -c->sine);
        out[2] = q15(horizontal, c->sine);
        out[3] = q15(vertical, c->cosine);
    } else {
        int32_t h = q15(horizontal, dsp1_signed(in[0] * 256));
        int32_t v = q15(vertical, dsp1_signed(in[1] * 256));
        out[0] = c->center[0] + q15(h, c->cosine) + q15(v, -c->sine);
        out[1] = c->center[1] - q15(h, c->sine) + q15(v, c->cosine);
    }
}

static void project(const Dsp1Camera *c, uint16_t screen, const uint16_t *in, uint16_t *out) {
    // Normalize the camera-space differences to one shared exponent.
    int32_t p[3];
    unsigned shifts[3], common = 30;
    for (unsigned i = 0; i < 3; ++i) {
        int32_t delta = dsp1_signed(in[i]) - c->origin[i];
        p[i] = down(dsp1_normalize_product(delta, &shifts[i]), 1);
        if (shifts[i] < common) common = shifts[i];
    }
    int32_t depth = 0;
    for (unsigned i = 0; i < 3; ++i) {
        unsigned extra = shifts[i] - common;
        // Alignment by eleven has the same reduced precision as the
        // four-shift normalization case in G37.
        if (extra == 11) extra = 15;
        if (extra > 15) p[i] = 0;
        p[i] = extra ? down(p[i], extra) : q15(p[i], 32767);
        depth -= q15(p[i], c->normal[i]);
    }
    int32_t power = 17 - (int32_t)common;
    depth = power < 0 ? down(depth, -power) : depth * (1 << power);
    int32_t denominator = screen + (depth == -1 ? 0 : down(depth, 1));
    unsigned shiftsZ;
    int32_t relative = dsp1_normalize_product(denominator, &shiftsZ);
    int32_t invPower;
    int32_t factor = dsp1_signed(q15(reciprocal(relative, &invPower), c->lens));
    int32_t zoom = c->lensPower + (int32_t)shiftsZ - 15;

    int32_t h = q15(p[0], q15(c->cosine, 32767)) + q15(p[1], q15(c->sine, 32767));
    int32_t v = q15(p[0], q15(c->tiltCos, -c->sine)) +
                q15(p[1], q15(c->tiltCos, c->cosine)) +
                q15(p[2], q15(-c->tiltSin, 32767));
    out[0] = scaled(q15(dsp1_signed(h), factor), zoom + power);
    out[1] = scaled(q15(dsp1_signed(v), factor), zoom + power);
    out[2] = scaled(factor, zoom + invPower - 7);
}

void dsp1_projection(Dsp1 *d, unsigned op) {
    if (op == 0x02) {
        for (unsigned i = 0; i < 7; ++i) d->parameters[i] = d->input[i];
        d->configured = true;
        configure(&d->camera, d->parameters, d->output);
    } else if (op == 0x06) {
        project(&d->camera, d->parameters[4], d->input, d->output);
    } else {
        ground(&d->camera, d->input, d->output, op == 0x0a);
    }
}
