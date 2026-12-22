// Eight columns of a complete planar row. Each 16-bit lane has one
// mask bit in each byte, testing the even and odd planes together.
#include <wasm_simd128.h>

#ifdef SIMD_DECODE
static inline v128_t simd_planes(unsigned pair, v128_t bits, int weights) {
    v128_t selected = wasm_v128_and(wasm_i16x8_splat(pair), bits);
    return wasm_v128_and(wasm_i8x16_ne(selected, wasm_i32x4_splat(0)),
                         wasm_i16x8_splat(weights));
}
#endif

static inline v128_t simd_indices(unsigned a, unsigned b, unsigned c, unsigned d, int flip) {
#ifdef SIMD_DECODE
    v128_t bits = flip ? wasm_u16x8_make(0x8080,0x4040,0x2020,0x1010,0x808,0x404,0x202,0x101)
                       : wasm_u16x8_make(0x101,0x202,0x404,0x808,0x1010,0x2020,0x4040,0x8080);
    v128_t low = wasm_v128_or(simd_planes(a, bits, 0x0201), simd_planes(b, bits, 0x0804));
    v128_t high = wasm_v128_or(simd_planes(c, bits, 0x2010), simd_planes(d, bits, 0x8040));
    v128_t pairs = wasm_v128_or(low, high);
    return wasm_v128_or(wasm_v128_and(pairs, wasm_i16x8_splat(255)), wasm_u16x8_shr(pairs, 8));
#else
    uint16_t indices[8];
    for (int i = 0; i < 8; ++i) {
        int bit = i ^ flip;
        unsigned pairs = ((a >> bit) & 0x101) | (((b >> bit) & 0x101) << 2) |
                         (((c >> bit) & 0x101) << 4) | (((d >> bit) & 0x101) << 6);
        indices[i] = (uint8_t)(pairs | (pairs >> 7));
    }
    return wasm_v128_load(indices);
#endif
}

#ifdef SIMD_MASKS
static inline void simd_paint4(uint32_t *dst, v128_t indices, v128_t code) {
    // A masked or transparent pixel must lose even to the backdrop.
    v128_t pixels = wasm_v128_and(wasm_v128_or(code, indices),
                                 wasm_i32x4_ne(indices, wasm_i32x4_splat(0)));
    wasm_v128_store(dst, wasm_u32x4_max(wasm_v128_load(dst), pixels));
}

static inline void simd_screen(Ppu *p, uint32_t *dst, int x, int layer, bool windowed,
                               v128_t indices, uint32_t code) {
    if (windowed) {
        v128_t windows = wasm_u16x8_load8x8(p->cache.windows + x);
        v128_t masked = wasm_v128_and(windows, wasm_i16x8_splat(1 << layer));
        indices = wasm_v128_and(indices, wasm_i16x8_eq(masked, wasm_i32x4_splat(0)));
    }
    v128_t prefix = wasm_i32x4_splat(code);
    simd_paint4(dst + x, wasm_u32x4_extend_low_u16x8(indices), prefix);
    simd_paint4(dst + x + 4, wasm_u32x4_extend_high_u16x8(indices), prefix);
}
#endif

static inline void simd_tile(Ppu *p, Scanline *row, int layer, int x, uint32_t code,
                             int flip, unsigned a, unsigned b, unsigned c, unsigned d) {
    v128_t indices = simd_indices(a, b, c, d, flip);
#ifdef SIMD_MASKS
    const Layer *l = &p->layer[layer];
    if (l->mainScreenEnabled)
        simd_screen(p, row->main, x, layer, l->mainScreenWindowed, indices, code);
    if (p->cache.needSub && l->subScreenEnabled)
        simd_screen(p, row->sub, x, layer, l->subScreenWindowed, indices, code);
#else
    uint16_t pixels[8];
    wasm_v128_store(pixels, indices);
    for (int i = 0; i < 8; ++i)
        if (pixels[i]) scan_paint(p, row, layer, x + i, code | pixels[i]);
#endif
}
