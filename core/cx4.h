#ifndef RIPPLE_CX4_H
#define RIPPLE_CX4_H

#include "snes.h"

enum { CX4_SINGLE = 1, CX4_SPLIT = 2 };

#ifdef CX4_DMA
typedef struct {
    uint32_t source, target;
    uint16_t left;
    uint8_t wait, data, duration;
    bool writing, locked, suspended, pending;
} Cx4Control;
#endif

#ifdef CX4_TIMING
typedef struct {
    uint64_t last;
    uint32_t busAddress;
    uint16_t remaining;
    uint8_t slot, fillWait, busWait, delay;
    bool write, wait;
} Cx4Clock;
#endif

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
#ifdef CX4_DMA
    Cx4Control control;
#ifdef CX4_FAST
    // Derived CPU/DMA mappings, never serialized.
    uint16_t mapped[32];
    unsigned count;
#endif
#endif
#ifdef CX4_TIMING
    Cx4Clock clock;
#endif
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

#ifdef CX4_FAST
void cx4_unmap(Cart *c);
#endif
void cx4_fields(Cx4 *d, StateHandler *sh);
bool cx4_valid_state(uint8_t *state, unsigned length);
const CartDevice *cx4_board(const uint8_t *header, unsigned offset, unsigned length);
#ifdef CX4_CPU
unsigned cx4_execute(Cx4 *d, uint16_t op);
void cx4_cpu_state(Cx4Cpu *r, StateHandler *sh);
#endif
#ifdef CX4_CACHE
uint8_t cx4_private_read(Cart *c, uint32_t address);
void cx4_preload(Cart *c);
bool cx4_ready(Cart *c);
unsigned cx4_step(Cart *c);
static inline unsigned cx4_cached_word(Cx4 *d) {
    const uint8_t *word = d->code[d->io[8]] + 2 * d->cpu.pc;
    return cx4_execute(d, word[0] | word[1] << 8);
}
#endif
#ifdef CX4_TIMING
void cx4_sync(Cart *c, uint64_t now);
void cx4_wake(Cart *c);
void cx4_bus(Cx4 *d, bool ram, bool write);
void cx4_clock_state(Cx4Clock *t, StateHandler *sh);
uint8_t cx4_status(const Cx4 *d);
unsigned cx4_wait(const Cx4 *d, unsigned address);
bool cx4_active(const Cx4 *d);
#endif
#ifdef CX4_DMA
bool cx4_dma_valid(const Cx4Control *m);
void cx4_control_state(Cx4Control *m, StateHandler *sh);
void cx4_control(Cart *c, unsigned port);
void cx4_dma_tick(Cart *c);
void cx4_stopped(Cart *c);
#endif

#endif
