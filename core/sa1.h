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
#ifdef SA1_CPU
    Cpu cpu;
    uint8_t bus, bmap, cbwe, ciwp, bbf;
    uint8_t scnt, cie, hostVectors[4];
    // Scratch valid only inside one call to sa1_step.
    bool resetting;
    unsigned accesses;
#endif
} Sa1;

#ifdef SA1_CPU
void sa1_cpu_init(Cart *c);
void sa1_cpu_state(Sa1 *d, StateHandler *sh);
unsigned sa1_step(Cart *c);
uint8_t sa1_rom_read(const Cart *c, uint8_t bank, uint16_t a);
#endif

const CartDevice *sa1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
