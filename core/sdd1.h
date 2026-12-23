#ifndef RIPPLE_SDD1_H
#define RIPPLE_SDD1_H
#include "snes.h"

#ifdef SDD1_DMA
typedef struct {
    uint32_t address;
    uint16_t count;
} Sdd1Channel;
void sdd1_observe(Cart *c, uint16_t port, uint8_t v);
void sdd1_launch(Cart *c, uint8_t mask);
void sdd1_stop(Cart *c, unsigned index);
bool sdd1_dma_read(Cart *c, unsigned index, const DmaChannel *q, uint8_t *value);
#endif

typedef struct {
    uint8_t enable, armed, bank[4];
#ifdef SDD1_DMA
    Sdd1Channel channel[8];
    uint8_t selected;
#endif
} Sdd1;

const CartDevice *sdd1_board(const uint8_t *header, unsigned offset, unsigned length);
unsigned sdd1_offset(const Cart *c, uint32_t address);
#endif
