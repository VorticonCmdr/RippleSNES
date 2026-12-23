#ifndef RIPPLE_SPC7110_H
#define RIPPLE_SPC7110_H
#include "snes.h"
#include "spc7110_decode.h"

typedef struct {
    uint8_t reg[16], selected, stage, latch, offset, ready, held, resync, initialized;
    uint32_t phase, wait;
    uint64_t last;
} SpcRtc;

void spc_rtc_fields(SpcRtc *, StateHandler *);
void spc_rtc_sync(Cart *);
void spc_rtc_advance(SpcRtc *, uint32_t);
uint8_t spc_rtc_read(Cart *, unsigned);
void spc_rtc_write(Cart *, unsigned, uint8_t);

// The model identifies the physical data ROM capacity in MiB.
typedef struct {
    uint8_t map[5];
#if SPC7110 >= 69
    uint8_t port[9];
#endif
#if SPC7110 >= 70
    uint8_t alu[16], pending[6];
    uint64_t mathDue;
#endif
#if SPC7110 >= 72
    uint8_t dc[13], mode;
    uint32_t origin;
    uint64_t decodeDue;
    SpcStream stream;
#endif
#if SPC7110 >= 73
    SpcRtc rtc;
#endif
} Spc7110;

void spc_fields(Spc7110 *, StateHandler *, bool clock);
bool spc_valid_state(uint8_t *, unsigned length, Cart *);
void spc_dcu_fields(Spc7110 *d, StateHandler *sh);
uint8_t spc_dcu_read(Cart *c, unsigned index);
void spc_dcu_write(Cart *c, unsigned index, uint8_t value);

void spc_schedule(Cart *c);
void spc_math_write(Cart *c, unsigned index, uint8_t value);

static inline unsigned spc_word(const uint8_t *v) { return v[0] | (v[1] << 8); }
static inline void spc_set_word(uint8_t *r, unsigned v) { r[0]=v; r[1]=v>>8; }
uint8_t spc_port_read(Cart *c, unsigned index);
void spc_port_write(Cart *c, unsigned index, uint8_t value);
const CartDevice *spc7110_board(const uint8_t *h, unsigned offset, unsigned length);
uint8_t spc7110_data(const Cart *c, uint32_t address);
#endif
