// Exclusive timing buckets for browsers without a common native profiler.
// Only the profile build imports a clock. Linker wrappers leave the sources intact.
#include "snes.h"
__attribute__((import_module("lab"), import_name("now"))) double now(void);
static double ppu_ms, apu_ms, frame_ms;
void __real_ppu_runLine(Ppu *, int);
int __real_apu_runCycles(Apu *, int);
void __real_snes_runFrame(Snes *);

void __wrap_ppu_runLine(Ppu *ppu, int line) {
    double start = now();
    __real_ppu_runLine(ppu, line);
    ppu_ms += now() - start;
}
int __wrap_apu_runCycles(Apu *apu, int wanted) {
    double start = now();
    int cycles = __real_apu_runCycles(apu, wanted);
    apu_ms += now() - start;
    return cycles;
}
void __wrap_snes_runFrame(Snes *snes) {
    double start = now();
    __real_snes_runFrame(snes);
    frame_ms += now() - start;
}

double elapsed(unsigned bucket) {
    return bucket == 0 ? ppu_ms : bucket == 1 ? apu_ms : frame_ms;
}
