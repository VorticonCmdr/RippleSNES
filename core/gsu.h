#ifndef RIPPLE_GSU_H
#define RIPPLE_GSU_H

#include "snes.h"

// Super FX boards. The CPU and the GSU have different address maps.
enum {
    GSU_GO = 0x20, GSU_R = 0x40, GSU_IRQ = 0x8000, // SFR
    GSU_RAN = 0x08, GSU_RON = 0x10,                // SCMR
};

#ifdef GSU_PIXELS
// One eight-pixel span of an SNES tile, stored directly in planar form.
typedef struct {
    uint32_t address;
    uint8_t depth, mask, planes[8];
} GsuRow;

typedef struct {
    GsuRow primary, secondary;
    uint8_t phase, plane, result, flushing;
} GsuPixels;
#endif

#ifdef GSU_TIMING
typedef struct {
    // Absolute master clocks. Zero means no transfer in flight.
    uint64_t at, romAt, ramAt, busFree;
    uint16_t address, data;
    uint8_t phase, bytes[3], index, fill, external;
    uint8_t reads, writes;
#ifdef GSU_PIXELS
    uint64_t pixelAt;
#endif
} GsuTiming;

void gsu_sync(Cart *c, uint64_t now);
void gsu_port_changed(Cart *c, uint16_t a, bool running);
void gsu_rom_request(Cart *c);
bool gsu_transfer(Cart *c, uint16_t address, bool store, bool byte, uint16_t *value);
void gsu_timing_state(Cart *c, StateHandler *sh);
#endif

typedef struct {
#ifdef GSU_VARIANTS
    // Immutable wiring derived at reset. Never restore it from state bytes.
    uint8_t model; // 0 = MARIO, 1 = GSU-1, 2 = GSU-2
#endif
    uint16_t r[16], sfr, cbr;
    uint8_t pbr, rombr, rambr, bramr, cfgr, scbr, clsr, scmr;
    uint8_t romData;
#ifdef GSU_CPU
    uint16_t ramaddr;
    uint8_t pipeline, src, dst, colr, por;
#endif
    uint8_t cache[512];
    uint32_t valid;
#ifdef GSU_TIMING
    GsuTiming timing;
#endif
#ifdef GSU_PIXELS
    GsuPixels pixels;
#endif
} Gsu;

static inline bool gsu_v4(const Gsu *g) {
#ifdef GSU_VARIANTS
    return g->model != 0;
#else
    (void)g;
    return false;
#endif
}

#ifdef GSU_CPU
// False leaves the current instruction pending.
bool gsu_step(Cart *cart);

static inline unsigned gsu_operands(unsigned op) {
    return op >= 0xf0 ? 2 : ((op >= 5 && op < 16) || (op >> 4) == 10);
}
#endif

#ifdef GSU_PIXELS
bool gsu_pixel_busy(const Gsu *g);
bool gsu_pixel(Gsu *g, bool read, uint16_t *value);
void gsu_pixel_edge(Cart *c, Gsu *g, uint64_t now);
void gsu_pixel_resume(Gsu *g, uint64_t now);
void gsu_pixel_state(Gsu *g, StateHandler *sh);
#endif

const CartDevice *gsu_board(const uint8_t *header, unsigned offset, unsigned length);

// GSU-side transfers return false on a missing grant, so the interpreter
// can wait without recursively advancing the host CPU.
bool gsu_read(Cart *cart, uint32_t address, uint8_t *value);
bool gsu_write(Cart *cart, uint32_t address, uint8_t value);

#endif
