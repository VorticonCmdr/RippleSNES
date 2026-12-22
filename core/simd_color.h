#include <wasm_simd128.h>

// Four RGB555 colors unpacked to byte lanes. Wasm SIMD has no gather,
// so keep palette fetches scalar. Direct color stays on the G6 path.
static inline v128_t simd_rgb(const Ppu *p, const uint32_t *src) {
#ifdef DECODED_PALETTE
    const uint32_t *rgb = p->cache.rgb;
    return wasm_i32x4_make(rgb[src[0] & 255], rgb[src[1] & 255],
                           rgb[src[2] & 255], rgb[src[3] & 255]);
#else
    v128_t rgb = wasm_i32x4_make(p->cgram[src[0] & 255], p->cgram[src[1] & 255],
                                 p->cgram[src[2] & 255], p->cgram[src[3] & 255]);
    v128_t red = wasm_v128_and(rgb, wasm_i32x4_splat(31));
    v128_t green = wasm_v128_and(wasm_i32x4_shl(rgb, 3), wasm_i32x4_splat(31 << 8));
    v128_t blue = wasm_v128_and(wasm_i32x4_shl(rgb, 6), wasm_i32x4_splat(31 << 16));
    return wasm_v128_or(red, wasm_v128_or(green, blue));
#endif
}

// Exact floor(n / 15) for 0 <= n <= 255 * 15, using two folds in base 16.
static inline v128_t simd_dim(v128_t values, v128_t brightness) {
    v128_t n = wasm_i16x8_mul(values, brightness);
    v128_t q = wasm_i16x8_add(wasm_i16x8_add(n, wasm_u16x8_shr(n, 4)), wasm_i16x8_splat(1));
    return wasm_u16x8_shr(wasm_i16x8_add(q, wasm_u16x8_shr(q, 8)), 4);
}

static inline v128_t simd_rgba(v128_t rgb, unsigned brightness) {
    v128_t bytes = wasm_v128_or(wasm_i32x4_shl(rgb, 3),
        wasm_v128_and(wasm_u32x4_shr(rgb, 2), wasm_i8x16_splat(7)));
    if (brightness != 15) {
        v128_t level = wasm_i16x8_splat(brightness);
        bytes = wasm_u8x16_narrow_i16x8(simd_dim(wasm_u16x8_extend_low_u8x16(bytes), level),
                                        simd_dim(wasm_u16x8_extend_high_u8x16(bytes), level));
    }
    return wasm_v128_or(bytes, wasm_i32x4_splat(0xff000000u));
}

static inline v128_t simd_window(v128_t inside, unsigned mode) {
    if (mode == 1) return wasm_v128_not(inside);
    if (mode == 2) return inside;
    return wasm_i32x4_splat(mode == 3 ? -1 : 0);
}

#ifdef SIMD_BLEND
static inline v128_t simd_blend(v128_t a, v128_t b, v128_t enabled,
                                v128_t half, bool subtract) {
    v128_t result = subtract ? wasm_u8x16_sub_sat(a, b) : wasm_i8x16_add(a, b);
    // Halving precedes saturation for addition. Negative differences
    // are always clamped to zero, including after an arithmetic shift.
    result = wasm_v128_bitselect(wasm_u8x16_shr(result, 1), result, half);
    return wasm_v128_bitselect(wasm_u8x16_min(result, wasm_i8x16_splat(31)), a, enabled);
}
#endif

static bool simd_output(Ppu *p, const Scanline *row) {
    if (p->directColor && bitDepthsPerMode[p->mode][0] == 8) return false;
    bool math = false;
    for (int i = 0; i < 6; i++) math |= p->mathEnabled[i];
    math &= p->preventMathMode != 3;
#ifndef SIMD_BLEND
    if (math) return false;
#else
    v128_t rules = wasm_i8x16_make(-p->mathEnabled[0], -p->mathEnabled[1],
        -p->mathEnabled[2], -p->mathEnabled[3], -p->mathEnabled[4], -p->mathEnabled[5],
        0,0,0,0,0,0,0,0,0,0);
    v128_t fixed = wasm_i32x4_splat(p->fixedColorR | (p->fixedColorG << 8) | (p->fixedColorB << 16));
#endif
    v128_t zero = wasm_i32x4_splat(0);
    for (int x = 0; x < 256; x += 4) {
        v128_t main = simd_rgb(p, row->main + x);
        v128_t sub = zero;
        if (p->cache.needSub) sub = simd_rgb(p, row->sub + x);
        if (p->subRow) wasm_v128_store(p->subRow + x, simd_rgba(sub, p->brightness));
        v128_t w = wasm_v128_load32_zero(p->cache.windows + x);
        w = wasm_i8x16_shuffle(w, w, 0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3);
        v128_t inside = wasm_i8x16_ne(wasm_v128_and(w, wasm_i8x16_splat(32)), zero);
        main = wasm_v128_andnot(main, simd_window(inside, p->clipMode));
#ifdef SIMD_BLEND
        if (math) {
            v128_t pixels = wasm_v128_load(row->main + x);
            v128_t layer = wasm_v128_and(wasm_u32x4_shr(pixels, LAYER_SHIFT), wasm_i32x4_splat(7));
            layer = wasm_v128_bitselect(wasm_i32x4_splat(5), layer, wasm_i32x4_eq(pixels, zero));
            layer = wasm_i8x16_shuffle(layer, layer, 0,0,0,0,4,4,4,4,8,8,8,8,12,12,12,12);
            v128_t enabled = wasm_v128_andnot(wasm_i8x16_swizzle(rules, layer),
                                               simd_window(inside, p->preventMathMode));
            v128_t operand = fixed;
            v128_t half = wasm_i32x4_splat(p->halfColor ? -1 : 0);
            if (p->addSubscreen) {
                v128_t present = wasm_i32x4_ne(wasm_v128_load(row->sub + x), zero);
                operand = wasm_v128_bitselect(sub, fixed, present);
                half = wasm_v128_and(half, present);
            }
            main = simd_blend(main, operand, enabled, half, p->subtractColor);
        }
#endif
        wasm_v128_store(p->mainRow + x, simd_rgba(main, p->brightness));
    }
    return true;
}
