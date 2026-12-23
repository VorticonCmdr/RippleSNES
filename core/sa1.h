#ifndef RIPPLE_SA1_H
#define RIPPLE_SA1_H

#include "snes.h"

#ifdef SA1_TIMING
enum { SA1_HOST_READ, SA1_HOST_WRITE, SA1_HOST_DMA };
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

#ifdef SA1_IRQ
typedef struct {
    uint64_t origin, match;
    uint16_t h, v, latchedH, latchedV;
    uint16_t irqSamples, nmiSamples;
    uint8_t host, flags, mode;
    bool nmiEdge;
    Cpu *active; // transient register copy during instruction reconstruction
} Sa1Irq;
#endif

#ifdef SA1_MATH
typedef struct {
    uint64_t done, ready, result, pending;
    uint32_t address, cursor; // staged byte address and active bit position
    uint16_t a, b, window;
    uint8_t mode, overflow, pendingOverflow, shift;
} Sa1Math;
#endif

#ifdef SA1_DMA
typedef struct {
    uint64_t next;
    uint32_t source, destination, from, to;
    uint16_t count, remaining;
    uint8_t control, latch;
    bool half;
    unsigned cpuBus; // transient, used only inside a single arbitration slot
} Sa1Dma;
#endif

#ifdef SA1_CHARS
typedef struct {
    uint64_t next;
    uint32_t source, tile, consumed;
    uint16_t base;
    uint8_t config, depth, columns, row, phase, ready;
    bool automatic;
    uint8_t brf[16], pixels[8];
    // Set for the current conversion slot only. The CPU may still use ROM.
    uint64_t busyAt;
    unsigned bus;
} Sa1Chars;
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
#ifdef SA1_IRQ
    Sa1Irq irq;
#endif
#ifdef SA1_MATH
    Sa1Math math;
#endif
#ifdef SA1_DMA
    Sa1Dma dma;
#endif
#ifdef SA1_CHARS
    Sa1Chars chars;
#endif
    // Scratch valid only inside one instruction attempt.
    bool resetting;
    unsigned accesses;
#endif
} Sa1;

#ifdef SA1_CPU
static inline void sa1_write_iram(Sa1 *d, uint32_t offset, uint8_t value) {
    if (d->ciwp & (1u << ((offset >> 8) & 7))) d->iram[offset & 0x7ff] = value;
}

static inline bool sa1_bw_writable(const Sa1 *d, unsigned index) {
    return (d->cbwe & 0x80) || index >= (256u << (d->bwpa & 15));
}

void sa1_cpu_init(Cart *c);
void sa1_cpu_state(Sa1 *d, StateHandler *sh);
unsigned sa1_step(Cart *c);
uint8_t sa1_rom_read(const Cart *c, uint8_t bank, uint16_t a);
#endif

#ifdef SA1_TIMING
void sa1_host(Snes *s, uint32_t address, unsigned cycles, unsigned kind);
void sa1_control(Cart *c, uint8_t previous);
void sa1_sync(Cart *c, uint64_t now);
void sa1_timing_state(Cart *c, Sa1 *d, StateHandler *sh);
#ifdef SA1_TIMING_TRACE
void sa1_trace(Cart *c, uint64_t at, unsigned kind, uint32_t address, uint8_t value);
#endif
#endif

#ifdef SA1_IRQ
uint64_t sa1_timer_match(uint64_t now, uint64_t origin, unsigned mode, unsigned x, unsigned y, bool pal);
void sa1_irq_state(Cart *c, Sa1 *d, StateHandler *sh);
void sa1_host_signal(Cart *c, uint8_t bits);
void sa1_signal(Cart *c, unsigned bits, uint64_t at);
void sa1_irq_host_write(Cart *c, unsigned a, uint8_t v);
void sa1_irq_write(Cart *c, unsigned a, uint8_t v);
uint8_t sa1_counter(Cart *c, unsigned a);
void sa1_fire(Cart *c);
static inline void sa1_pins(Sa1 *d, Cpu *cpu) {
    cpu_setIrq(cpu, (d->irq.flags & d->cie & 0xe0) != 0);
    if (d->irq.nmiEdge) {
        cpu_nmi(cpu);
        d->irq.nmiEdge = false;
    }
}

static inline void sa1_sample_pins(Sa1 *d, unsigned index, bool replay) {
    Sa1Irq *q = &d->irq;
    Cpu *cpu = q->active;
    unsigned bit = 1u << index;
    if (replay) {
        cpu->irqWanted = (q->irqSamples & bit) != 0;
        cpu->nmiWanted = (q->nmiSamples & bit) != 0;
    } else {
        sa1_pins(d, cpu);
        if (cpu->irqWanted) q->irqSamples |= bit;
        if (cpu->nmiWanted) q->nmiSamples |= bit;
    }
}

#ifdef SA1_FAST_BUS
#define sa1_sample sa1_sample_pins
#else
void sa1_sample(Sa1 *d, unsigned index, bool replay);
#endif
uint64_t sa1_access_time(const Cart *c, const Sa1 *d);
uint64_t sa1_deadline(const Sa1 *d);
void sa1_reschedule(Cart *c);
#endif

#ifdef SA1_MATH
uint8_t sa1_rom_bus(const Cart *c, uint32_t address);
uint8_t sa1_math_read(Cart *c, unsigned a);
void sa1_math_write(Cart *c, unsigned a, uint8_t v);
void sa1_math_finish(Cart *c, uint64_t at);
void sa1_math_state(Cart *c, Sa1 *d, StateHandler *sh);
#endif

#ifdef SA1_DMA
void sa1_dma_write(Cart *c, unsigned reg, uint8_t v, bool host);
void sa1_dma_tick(Cart *c, uint64_t at);
bool sa1_dma_valid(unsigned control);
void sa1_dma_state(Cart *c, Sa1 *d, StateHandler *sh);
bool sa1_dma_busy(const Sa1 *d, uint64_t at, unsigned bus);
#endif

#ifdef SA1_CHARS
void sa1_char_write(Cart *c, unsigned reg, uint8_t v, bool host);
bool sa1_char_read(Cart *c, uint32_t address, uint8_t *value);
void sa1_char_tick(Cart *c, uint64_t at);
void sa1_char_state(Cart *c, Sa1 *d, StateHandler *sh);
#endif

#ifdef SA1_BUS_TRACE
void sa1_bus_trace(Cart *c, bool host, unsigned address, uint8_t value);
#endif

// A null cart reads or writes a detached snapshot without scheduling events.
void sa1_fields(Cart *c, Sa1 *d, StateHandler *sh);
bool sa1_valid_state(uint8_t *state, unsigned length, bool pal);
const CartDevice *sa1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
