#ifndef RIPPLE_GSU_H
#define RIPPLE_GSU_H

#include "snes.h"

// Original MARIO board. The CPU and the GSU have different address maps.
enum {
    GSU_GO = 0x20, GSU_R = 0x40, GSU_IRQ = 0x8000, // SFR
    GSU_RAN = 0x08, GSU_RON = 0x10,                // SCMR
};

typedef struct {
    uint16_t r[16], sfr, cbr;
    uint8_t pbr, rombr, rambr, bramr, cfgr, scbr, clsr, scmr;
    uint8_t romData;
#ifdef GSU_CPU
    uint16_t ramaddr;
    uint8_t pipeline, src, dst, colr, por;
#endif
    uint8_t cache[512];
    uint32_t valid;
} Gsu;

#ifdef GSU_CPU
// False leaves the current instruction pending (missing grant or G30 pixel op).
bool gsu_step(Cart *cart);
#endif

const CartDevice *gsu_board(const uint8_t *header, unsigned offset, unsigned length);

// GSU-side transfers return false on a missing grant, so the interpreter
// can wait without recursively advancing the host CPU.
bool gsu_read(Cart *cart, uint32_t address, uint8_t *value);
bool gsu_write(Cart *cart, uint32_t address, uint8_t value);

#endif
