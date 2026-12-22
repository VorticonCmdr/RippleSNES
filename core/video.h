#ifndef RIPPLE_VIDEO_H
#define RIPPLE_VIDEO_H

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
    return ((value << 3) | (value >> 2)) * brightness / 15;
}

static inline uint32_t video_rgba(unsigned r, unsigned g, unsigned b, unsigned brightness) {
    return 0xff000000u | video_channel(r, brightness) |
           (video_channel(g, brightness) << 8) | (video_channel(b, brightness) << 16);
}

static inline void video_expand(VideoField *field, unsigned y, uint32_t *out) {
    const uint32_t *main = video_row(field, y);
    const uint32_t *sub = field->wide[y] ? field->sub + y * 256 : main;
    for (unsigned x = 0; x < 256; ++x) {
        out[x * 2] = sub[x];
        out[x * 2 + 1] = main[x];
    }
}
#endif
