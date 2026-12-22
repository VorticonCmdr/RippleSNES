#include <wasm_simd128.h>

// The echo ring is stored in chronological order starting after the
// current index. Multiply at full width and shift each product separately.
static inline int simd_echo(const int16_t *ring, v128_t order, v128_t coefficients) {
    v128_t taps = wasm_i8x16_swizzle(wasm_v128_load(ring), order);
    v128_t low = wasm_i32x4_shr(wasm_i32x4_extmul_low_i16x8(taps, coefficients), 6);
    v128_t high = wasm_i32x4_shr(wasm_i32x4_extmul_high_i16x8(taps, coefficients), 6);
    int last = wasm_i32x4_extract_lane(high, 3);
    v128_t sum = wasm_i32x4_add(low, wasm_i32x4_replace_lane(high, 3, 0));
    sum = wasm_i32x4_add(sum, wasm_i32x4_shuffle(sum, sum, 2, 3, 0, 1));
    // LakeSnes wraps to signed 16 bits before adding the eighth tap.
    return (int16_t)(wasm_i32x4_extract_lane(sum, 0) + wasm_i32x4_extract_lane(sum, 1)) + last;
}

static inline v128_t simd_order(unsigned index) {
    v128_t bytes = wasm_i8x16_make(0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15);
    return wasm_v128_and(wasm_i8x16_add(bytes, wasm_i8x16_splat(2 * (index + 1))),
                         wasm_i8x16_splat(15));
}
