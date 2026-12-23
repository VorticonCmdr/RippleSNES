#ifndef RIPPLE_SDD1_H
#define RIPPLE_SDD1_H
#include "snes.h"

typedef struct {
    uint8_t enable, armed, bank[4];
} Sdd1;

const CartDevice *sdd1_board(const uint8_t *header, unsigned offset, unsigned length);
unsigned sdd1_offset(const Cart *c, uint32_t address);
#endif
