// Untimed build only. Count visible scanlines at the renderer's decision point.
#include "snes.h"

static unsigned rows[2];
void __real_ppu_runLine(Ppu *, int);

void __wrap_ppu_runLine(Ppu *ppu, int line) {
    ++rows[ppu->forcedBlank];
    __real_ppu_runLine(ppu, line);
}

unsigned blank_rows(unsigned blank) { return rows[!!blank]; }
