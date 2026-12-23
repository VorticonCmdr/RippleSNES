#ifndef RIPPLE_SPC7110_H
#define RIPPLE_SPC7110_H
#include "snes.h"

// The model identifies the physical data ROM capacity in MiB.
typedef struct {
    uint8_t map[5];
} Spc7110;

const CartDevice *spc7110_board(const uint8_t *h, unsigned offset, unsigned length);
uint8_t spc7110_data(const Cart *c, uint32_t address);
#endif
