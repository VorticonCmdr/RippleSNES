#ifndef RIPPLE_SA1_H
#define RIPPLE_SA1_H

#include "snes.h"

// Mapper 7. Cart owns BW-RAM, so only the internal RAM belongs here.
typedef struct {
    uint8_t iram[2048];
    uint8_t banks[4], bmaps, sbwe, bwpa, siwp;
    uint8_t vectors[6], sie, ccnt;
    uint16_t entry;
    bool released;
} Sa1;

const CartDevice *sa1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
