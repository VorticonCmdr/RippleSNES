#ifndef RIPPLE_CX4_H
#define RIPPLE_CX4_H

#include "snes.h"

enum { CX4_SINGLE = 1, CX4_SPLIT = 2 };

typedef struct {
    uint8_t ram[3072];
    uint8_t io[0x13]; // $7F40..52, little-endian host latches
    uint8_t vectors[32];
    uint8_t gpr[16 * 3];
} Cx4;

const CartDevice *cx4_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
