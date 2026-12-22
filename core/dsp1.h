#ifndef RIPPLE_DSP1_H
#define RIPPLE_DSP1_H

#include "snes.h"

// Mapper 6 models the cartridge math processor, independent of the APU DSP.
// These IDs describe wiring only. The header does not identify firmware.
enum { DSP1_LO_SMALL = 1, DSP1_LO_LARGE, DSP1_HI };

typedef struct {
    uint8_t command;
    bool pending;
} Dsp1;

const CartDevice *dsp1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
