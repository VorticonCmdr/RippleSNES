#ifndef RIPPLE_ARM6_H
#define RIPPLE_ARM6_H
#include "st018_bus.h"

// Architectural and in-flight state, all fields full words for snapshots.
// r[] holds the visible bank. Saved pairs and the alternate FIQ bank
// exchange values on a mode change.
typedef struct {
    uint32_t r[16], cpsr, spsr[6], pair[6][2], alt[5];
    uint32_t fetch, decode, op, fill;
    uint32_t pending, idle, address, mask, value, end;
} Arm6;

bool arm6_valid(const Arm6 *);
void arm6_reset(Arm6 *);
void arm6_run(Arm6 *, St018Bus *, uint32_t);
bool arm6_tick(Arm6 *, St018Bus *);
#endif
