#ifndef RIPPLE_VIDEO_H
#define RIPPLE_VIDEO_H
#ifdef SIMD_CONVERT
#include <wasm_simd128.h>
#endif

// Keep both fields even when a progressive frame only displays one. The PPU
// latches overscan after line 224 and interlace at VBlank. Keep overscan's
// last 15 rows outside the black borders of the compact 256 x 240 view.
typedef struct {
    uint32_t main[240 * 256];
    uint32_t tail[15 * 256];
    uint32_t sub[239 * 256];
    bool wide[239];
} VideoField;

static inline uint32_t *video_row(VideoField *field, unsigned y) {
    return y < 224 ? field->main + (8 + y) * 256 : field->tail + (y - 224) * 256;
}

static inline void video_black(uint32_t *p, unsigned n) {
    for (unsigned i = 0; i < n; ++i) p[i] = 0xff000000u;
}

static inline void video_reset(VideoField *field) {
    video_black(field->main, 240 * 256);
    video_black(field->tail, 15 * 256);
    video_black(field->sub, 239 * 256);
    for (unsigned i = 0; i < 239; ++i) field->wide[i] = false;
}

// Same five-bit expansion and integer brightness rounding as LakeSnes.
// Wasm is little endian, so the byte order in memory is RGBA.
static inline unsigned video_channel(unsigned value, unsigned brightness) {
#ifdef BRIGHTNESS_TABLE
#define CHANNEL(v, b) ((((v) << 3) | ((v) >> 2)) * (b) / 15)
#define FOUR(v, b) CHANNEL(v,b), CHANNEL(v+1,b), CHANNEL(v+2,b), CHANNEL(v+3,b)
#define ROW(b) { FOUR(0,b), FOUR(4,b), FOUR(8,b), FOUR(12,b), \
                 FOUR(16,b), FOUR(20,b), FOUR(24,b), FOUR(28,b) }
    static const uint8_t levels[16][32] = {
        ROW(0), ROW(1), ROW(2), ROW(3), ROW(4), ROW(5), ROW(6), ROW(7),
        ROW(8), ROW(9), ROW(10), ROW(11), ROW(12), ROW(13), ROW(14), ROW(15)
    };
#undef ROW
#undef FOUR
#undef CHANNEL
    return levels[brightness][value];
#else
    return ((value << 3) | (value >> 2)) * brightness / 15;
#endif
}

static inline uint32_t video_rgba(unsigned r, unsigned g, unsigned b, unsigned brightness) {
    return 0xff000000u | video_channel(r, brightness) |
           (video_channel(g, brightness) << 8) | (video_channel(b, brightness) << 16);
}

static inline void video_expand(VideoField *field, unsigned y, uint32_t *out) {
    const uint32_t *main = video_row(field, y);
    const uint32_t *sub = field->wide[y] ? field->sub + y * 256 : main;
#ifdef SIMD_CONVERT
    for (unsigned x = 0; x < 256; x += 4) {
        v128_t a = wasm_v128_load(sub + x), b = wasm_v128_load(main + x);
        wasm_v128_store(out + x * 2, wasm_i32x4_shuffle(a, b, 0, 4, 1, 5));
        wasm_v128_store(out + x * 2 + 4, wasm_i32x4_shuffle(a, b, 2, 6, 3, 7));
    }
#else
    for (unsigned x = 0; x < 256; ++x) {
        out[x * 2] = sub[x];
        out[x * 2 + 1] = main[x];
    }
#endif
}
#endif
