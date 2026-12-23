#ifndef RIPPLE_UPD96050_H
#define RIPPLE_UPD96050_H
#include <stdint.h>

enum { UPD_PROGRAM = 16384, UPD_DATA = 2048 };
typedef struct {
    uint32_t program[UPD_PROGRAM];
    uint16_t data[UPD_DATA];
} UpdRom;

typedef struct {
    uint16_t stack[16], pc, rp, dp, sp, si, so, k, l, m, n;
    uint16_t acc[2], tr, trb, dr, sr, flags[2];
} UpdCpu;

void upd_unpack(UpdRom *, const uint8_t *program, const uint8_t *data);
void upd_step(UpdCpu *, const UpdRom *, uint8_t *ram);
uint8_t upd_port(UpdCpu *, unsigned address, int write, uint8_t value);
#endif
