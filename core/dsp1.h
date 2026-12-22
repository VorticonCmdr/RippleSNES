#ifndef RIPPLE_DSP1_H
#define RIPPLE_DSP1_H

#include "snes.h"

// Mapper 6 models the cartridge math processor, independent of the APU DSP.
// These IDs describe wiring only. The header does not identify firmware.
enum { DSP1_LO_SMALL = 1, DSP1_LO_LARGE, DSP1_HI };

#ifdef DSP1_PROTOCOL
enum Dsp1Stage {
    DSP1_IDLE, DSP1_DECODE, DSP1_INPUT, DSP1_NEXT_INPUT, DSP1_EXECUTE,
    DSP1_OUTPUT, DSP1_NEXT_OUTPUT, DSP1_FINISH, DSP1_FROZEN, DSP1_UNIMPLEMENTED
};

#ifdef DSP1_PROJECTION
// Persist only the original seven words. Rebuild the derived geometry on load.
typedef struct {
    int32_t normal[3], origin[3], center[2];
    int32_t sine, cosine, tiltSin, tiltCos;
    int32_t offset, height, heightPower, lens, lensPower;
    uint16_t groundSec[2], rasterSec[2];
} Dsp1Camera;
#endif

typedef struct {
#ifdef DSP1_PROJECTION
    Dsp1Camera camera;
    uint16_t parameters[7];
    bool configured;
#endif
#ifdef DSP1_TRANSFORMS
    uint16_t matrix[3][9];
#endif
#ifdef DSP1_SYNC_ROW
    bool syncRow;
#endif
    uint16_t dr, input[7], output[4];
    uint8_t command, stage, index;
    bool high;
} Dsp1;

static inline int32_t dsp1_signed(uint16_t word) {
    return word < 0x8000 ? (int32_t)word : (int32_t)word - 65536;
}

#ifdef DSP1_PROJECTION
void dsp1_camera_restore(Dsp1 *d);
void dsp1_projection(Dsp1 *d, unsigned op);
#endif
#ifdef DSP1_TRANSFORMS
bool dsp1_transform(Dsp1 *d, unsigned op);
#endif
#ifdef DSP1_MATH
bool dsp1_math(Dsp1 *d, unsigned op);
#endif
#ifdef DSP1_SYNC_ROW
bool dsp1_valid_state(const uint8_t *state, unsigned length);
#endif
void dsp1_reset(Cart *c);
void dsp1_sync(Cart *c, uint64_t now);
void dsp1_state(Cart *c, StateHandler *sh);
uint8_t dsp1_status(const Dsp1 *d);
uint8_t dsp1_transfer(Cart *c, bool write, uint8_t value);
#else
typedef struct {
    uint8_t command;
    bool pending;
} Dsp1;
#endif

#ifdef DSP1_ROM_PAGES
uint8_t *dsp1_rom_page(const Cart *c, uint8_t bank, uint16_t base);
#endif

const CartDevice *dsp1_board(const uint8_t *header, unsigned offset, unsigned length);

#endif
