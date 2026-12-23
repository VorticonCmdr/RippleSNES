#ifndef RIPPLE_ST010_COMMANDS_H
#define RIPPLE_ST010_COMMANDS_H
// Provisional command latency in SNES master clocks. Hardware timing
// is unknown. Use a single deterministic deadline visible to polling.
enum { ST010_DELAY = 64 };

static inline unsigned word(const uint8_t *p) {
    return p[0] | ((unsigned)p[1] << 8);
}

static inline int signed16(unsigned v) {
    return (int)(v & 32767) - (int)(v & 32768);
}

static inline int number(const uint8_t *p) {
    return signed16(word(p));
}

static inline void store16(uint8_t *p, uint32_t v) {
    p[0] = v;
    p[1] = v >> 8;
}

static inline void store32(uint8_t *p, uint32_t v) {
    store16(p, v);
    store16(p + 2, v >> 16);
}

static void st010_complete(uint8_t *out, const uint8_t *in, unsigned op) {
    switch (op) {
        case 6:
            store32(out + 16, 2u * number(in) * number(in + 2));
            break;
        default: break;
    }
}
#endif
