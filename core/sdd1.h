#ifndef RIPPLE_SDD1_H
#define RIPPLE_SDD1_H
#include "snes.h"
#include "sdd1_decode.h"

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
#ifdef SDD1_STREAM
    uint8_t owner; // channel + 1, or zero when idle
    Sdd1Stream stream;
#endif
#endif
} Sdd1;

bool sdd1_valid_state(uint8_t *state, unsigned length);
void sdd1_fields(Sdd1 *d, StateHandler *sh);
const CartDevice *sdd1_board(const uint8_t *header, unsigned offset, unsigned length);
unsigned sdd1_offset(const Cart *c, uint32_t address);
#endif
