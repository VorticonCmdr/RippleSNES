#ifndef RIPPLE_MOUSE_H
#define RIPPLE_MOUSE_H

// A mouse shares the controller latch and drives serial data bit zero.
// Store the shifting report itself, so a save can split a 32-clock read.
typedef struct {
    uint32_t report;
    int16_t dx, dy;
    uint8_t speed, signs;
} Mouse;

enum { PAD_DEVICE = 1, MOUSE_DEVICE = 2 };

static inline unsigned mouse_axis(Mouse *m, int16_t *pending, unsigned sign) {
    // Measured acceleration curves from SNESdev's Mouse documentation.
    static const uint8_t curves[2][8] = {
        {0, 1, 2, 3, 8, 10, 12, 21},
        {0, 1, 4, 9, 12, 20, 24, 28}
    };
    int delta = *pending;
    if (delta < 0) m->signs |= sign;
    if (delta > 0) m->signs &= ~sign;
    int n = delta < 0 ? -delta : delta;
    // Preserve excess linear travel for the next poll. The accelerated
    // modes instead saturate at the last entry of the speed curve.
    if (n > 127) n = 127;
    *pending += delta < 0 ? n : -n;
    if (m->speed == 1 || m->speed == 2)
        n = curves[m->speed - 1][n > 7 ? 7 : n];
    return n | ((m->signs & sign) ? 128 : 0);
}

static inline void mouse_latch(Mouse *m, unsigned buttons) {
    unsigned header = 1 | (m->speed << 4) | ((buttons & 3) << 6);
    unsigned y = mouse_axis(m, &m->dy, 2);
    unsigned x = mouse_axis(m, &m->dx, 1);
    m->report = (header << 16) | (y << 8) | x;
}

static inline uint8_t mouse_read(Mouse *m, bool latch) {
    if (latch) {
        m->speed = (m->speed + 1) % 3;
        return 0;
    }
    uint8_t bit = m->report >> 31;
    m->report = (m->report << 1) | 1;
    return bit;
}

static inline int16_t mouse_accumulate(int previous, unsigned word) {
    // Sign extend a 14-bit delta without relying on signed right shift.
    int n = previous + (int)((word & 0x3fff) ^ 0x2000) - 0x2000;
    return n < -32767 ? -32767 : n > 32767 ? 32767 : n;
}
#endif
