#ifndef RIPPLE_SA1_H
#define RIPPLE_SA1_H

#include "snes.h"

#ifdef SA1_TIMING
enum { SA1_FREE, SA1_ROM, SA1_IRAM, SA1_BW, SA1_FAST };
enum { SA1_READ, SA1_WRITE, SA1_IDLE, SA1_WAIT };
typedef struct {
    uint64_t next, hostEnd, refresh;
    uint32_t high;              // adjacent upper byte of the current ROM word
    uint8_t host, used, data[16];
    bool half;                  // first phase of a two-slot transfer completed
    // Transient interpreter replay, never part of a snapshot.
    uint64_t limit;
    unsigned pos;
    bool blocked;
} Sa1Timing;
#endif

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
#ifdef SA1_TIMING
    Sa1Timing timing;
#endif
    // Scratch valid only inside one instruction attempt.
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

#ifdef SA1_TIMING
void sa1_host(Snes *s, uint32_t address, unsigned cycles, bool cpuRead);
void sa1_control(Cart *c, uint8_t previous);
void sa1_sync(Cart *c, uint64_t now);
void sa1_timing_state(Cart *c, StateHandler *sh);
#ifdef SA1_TIMING_TRACE
void sa1_trace(Cart *c, uint64_t at, unsigned kind, uint32_t address, uint8_t value);
#endif
#endif

const CartDevice *sa1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
