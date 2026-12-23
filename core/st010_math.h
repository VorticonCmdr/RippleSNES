#ifndef RIPPLE_ST010_MATH_H
#define RIPPLE_ST010_MATH_H
#include "st010_tables.h"

// Explicit floor for negative Q15 products, including discarded fractions.
static inline int down(int v, unsigned bits) {
    return v >= 0 ? (int)((unsigned)v >> bits) : -1 - (int)((unsigned)~v >> bits);
}

static inline int magnitude(int v) { return v < 0 ? -v : v; }

static unsigned heading(int x, int y, uint8_t *out) {
    unsigned quadrant = 0;
    int a = x, b = y;
    if (y < 0 && x <= 0) {
        a = signed16(-x);
        b = signed16(-y);
        quadrant = 0x8000;
    } else if (x < 0) {
        a = y;
        b = signed16(-x);
        quadrant = 0xc000;
    } else if (y < 0) {
        a = signed16(-y);
        b = x;
        quadrant = 0x4000;
    }
    while (a > 31 || b > 31) {
        if (a > 1) a /= 2;
        if (b > 1) b /= 2;
    }
    if (out) {
        store16(out, a);
        store16(out+2, b);
        store16(out+4, !x && y < 0 ? 0x4000 : quadrant);
        store16(out+6, y);
    }
    unsigned angle = angles[32 * (a & 31) + (b & 31)];
    return (quadrant | (angle << 8)) ^ 0x8000;
}

static unsigned distance16(int x, int y) {
    int a = signed16(magnitude(x)), b = signed16(magnitude(y));
    if ((uint16_t)a < (uint16_t)b) {
        int t = a;
        a = b;
        b = t;
    }
    return (4u * (0x3d78*a + 0x1976*b) + 32768u) >> 16;
}

static void rotate(uint8_t *out, int x, int y, unsigned phase) {
    int s = phases[phase], c = phases[(phase + 64) & 255];
    store16(out, down(x*c, 15) + down(y*s, 15));
    store16(out+2, down(y*c, 15) - down(x*s, 15));
}
#endif
