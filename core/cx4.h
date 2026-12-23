#ifndef RIPPLE_CX4_H
#define RIPPLE_CX4_H

#include "snes.h"

enum { CX4_SINGLE = 1, CX4_SPLIT = 2 };

#ifdef CX4_CPU
enum { CX4_V = 1, CX4_C = 2, CX4_Z = 4, CX4_N = 8 };
typedef struct {
    uint32_t a, hi, lo, mdr, mar, rom, ram, dpr;
    uint32_t stack[8];  // packed PB:PC, newest return first
    uint16_t pb, p;
    uint8_t pc, flags;
    bool running;
} Cx4Cpu;
#endif

typedef struct {
#ifdef CX4_CACHE
    uint8_t code[2][512];
    uint32_t tag[2];
    uint8_t valid;
    bool rollover;
#endif
#ifdef CX4_CPU
    Cx4Cpu cpu;
#endif
    uint8_t ram[3072];
    uint8_t io[0x13]; // $7F40..52, little-endian host latches
    uint8_t vectors[32];
    uint8_t gpr[16 * 3];
} Cx4;

const CartDevice *cx4_board(const uint8_t *header, unsigned offset, unsigned length);
#ifdef CX4_CPU
unsigned cx4_execute(Cx4 *d, uint16_t op);
void cx4_cpu_state(Cx4Cpu *r, StateHandler *sh);
#endif
#ifdef CX4_CACHE
uint8_t cx4_private_read(Cart *c, uint32_t address);
void cx4_preload(Cart *c);
unsigned cx4_step(Cart *c);
#endif

#endif
