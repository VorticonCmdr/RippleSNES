#ifndef RIPPLE_ST010_RACE_H
#define RIPPLE_ST010_RACE_H

// Stable descending order. Both arrays occupy exactly 32 words.
static void standings(uint8_t *out, const uint8_t *in) {
    unsigned n = word(in + 0x24);
    if (n > 32) return;
    for (unsigned i = 0; i < 2*n; i += 2) {
        unsigned rank = word(in + 0x40 + i), j = i;
        while (j && word(out + 0x40 + j-2) < rank) {
            store16(out + 0x40 + j, word(out + 0x40 + j-2));
            store16(out + 0x80 + j, word(out + 0x80 + j-2));
            j -= 2;
        }
        store16(out + 0x40 + j, rank);
        store16(out + 0x80 + j, word(in + 0x80 + i));
    }
}

static void navigate(uint8_t *out, const uint8_t *in) {
    int dx = signed16(word(in) - word(in+6));
    int dy = signed16(word(in+2) - word(in+10));
    unsigned angle = word(in+12);
    int delta = signed16(heading(dx, dy, NULL) - angle);
    if (delta < 0) angle -= 640;
    else if (delta >= 256) angle += 640;

    // Absolute value wraps to -32768 for the exact half-turn.
    unsigned loss = (uint16_t)down(signed16(magnitude(delta)), 4);
    unsigned speed = word(in+20);
    if (loss < 256) {
        speed += word(in+22);
        if (speed > word(in+24)) speed = word(in+24);
    } else speed = speed > loss ? speed - loss : 0;

    for (unsigned i = 0; i < 2; ++i) {
        unsigned offset = 4 + 4*i;
        uint32_t position = word(in+offset) | (word(in+offset+2) << 16);
        int unit = down(phases[((angle >> 8) + 64*i) & 255], 5);
        store32(out+offset, (position - 2u*unit*(speed >> 8)) & 0x1fffffff);
    }
    store16(out+12, angle);
    store16(out+14, delta);
    store16(out+16, dx);
    store16(out+18, dy);
    store16(out+20, speed);
    int vertical = in[27] >> 7;
    if (magnitude(dx) < (vertical ? 8 : 128) && magnitude(dy) < (vertical ? 128 : 8)) {
        store16(out, word(in+30));
        store16(out+2, word(in+32) & 4095);
        store16(out+26, (in[33] & 128) ? 65535 : 0);
        store16(out+28, word(in+28) | 8);
    }
}

static void raster(uint8_t *out, unsigned phase) {
    int s = phases[phase], c = phases[(phase + 64) & 255];
    store16(out, phase);
    for (int i = 0; i < 176; ++i) {
        int divisor = 44 + 5*i;
        int scale = (39424 + divisor/2) / divisor;
        int a = down(scale*c, 15), b = down(scale*s, 15);
        store16(out + 0xf0 + 2*i, a);
        store16(out + 0x250 + 2*i, b);
        store16(out + 0x3b0 + 2*i, b ? ~b : 0);
        store16(out + 0x510 + 2*i, a);
    }
}
#endif
