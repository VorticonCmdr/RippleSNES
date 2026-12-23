#ifndef RIPPLE_SPC7110_DECODE_H
#define RIPPLE_SPC7110_DECODE_H
#include <stdint.h>
#include <stdbool.h>

typedef int (*SpcFetch)(void *,uint32_t);
typedef struct {
    uint8_t context[75], bpp, bits, history, pos, tile[32];
    uint16_t range, input;
    uint32_t next, row;
    uint64_t pixels, colors;
} SpcStream;

bool spc_begin(SpcStream *, SpcFetch, void *, uint32_t origin, unsigned mode, uint16_t skip);
int spc_next(SpcStream *, SpcFetch, void *, uint8_t stride);
#endif
