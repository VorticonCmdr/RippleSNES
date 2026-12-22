// Compiled only in the WASI differential driver.
#ifdef SIMD_CONVERT
static void test_color(void) {
    for (unsigned n = 0; n <= 3825; n++) {
        v128_t q = simd_dim(wasm_i16x8_splat(n), wasm_i16x8_splat(1));
        assert(wasm_i16x8_extract_lane(q, 0) == n / 15);
    }
    for (int level = 0; level < 16; level++) {
        for (unsigned color = 0; color < 32768; color++) {
            unsigned r = color & 31, g = (color >> 5) & 31, b = color >> 10;
            v128_t pixels = simd_rgba(wasm_i32x4_splat(r | (g << 8) | (b << 16)), level);
            assert((uint32_t)wasm_i32x4_extract_lane(pixels, 0) == video_rgba(r, g, b, level));
        }
    }
#ifdef SIMD_BLEND
    for (int a = 0; a < 32; a++) for (int b = 0; b < 32; b++) {
        for (int flags = 0; flags < 8; flags++) {
            bool enabled = flags & 1, half = flags & 2, sub = flags & 4;
            int value = sub ? a - b : a + b;
            if (half) value >>= 1;
            if (value < 0) value = 0;
            if (value > 31) value = 31;
            v128_t result = simd_blend(wasm_i8x16_splat(a), wasm_i8x16_splat(b),
                                       wasm_i32x4_splat(-enabled), wasm_i32x4_splat(-half), sub);
            assert(wasm_i8x16_extract_lane(result, 0) == (enabled ? value : a));
        }
    }
#endif
}
#endif

#ifdef SIMD_ECHO
#include "simd_echo.h"
static void test_echo(void) {
    uint32_t saved = seed;
    for (unsigned i = 0; i < 65536; i++) {
        int16_t ring[8];
        int8_t coefficients[8];
        for (int j = 0; j < 8; j++) {
            ring[j] = (int16_t)next() >> 1;
            coefficients[j] = next();
        }
        int sum = 0;
        for (int j = 0; j < 8; j++) {
            sum += (ring[(i + 1 + j) & 7] * coefficients[j]) >> 6;
            if (j == 6) sum = (int16_t)sum;
        }
        assert(simd_echo(ring, simd_order(i & 7), wasm_i16x8_load8x8(coefficients)) == sum);
    }
    seed = saved;
}
#endif
