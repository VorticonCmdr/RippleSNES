// Diagnostic builds only. Use LakeSnes's own endian-independent state writer.
// Capture a copy of the top-level struct so saving cannot clear the event cache.
#include "player.c"
#include <stdio.h>
#include <stdlib.h>
#include "steps.h"

// 32-bit words followed by serialized components. PCM and pixels are separate.
static uint32_t header[16];
static StateHandler *state;

#ifdef TILE_STATS
unsigned tile_stats(unsigned group, unsigned kind) {
    PpuCache *cache = &console->ppu->cache;
    if (kind >= 3) return 0;
    switch (group) {
        case 0: return cache->hits[kind];
        case 1: return cache->misses[kind];
        case 2: return cache->transparent[kind];
        case 3: return cache->invalidated[kind];
        case 4: return sizeof cache->rows;
        default: return 0;
    }
}
#endif

uint8_t *snapshot_data(void) { return state->data; }
uint32_t *snapshot(void) {
    if (!state) state = sh_init(true, NULL, 0);
    state->offset = 0;
    // snes_handleState serializes WRAM and all components. Append audio history
    // omitted by save states, which influences resampling across boundaries.
    Snes *copy = malloc(sizeof *copy);
    *copy = *console;
    snes_handleState(copy, state);
    free(copy);
    Dsp *dsp = console->apu->dsp;
    sh_handleByteArray(state, (uint8_t *)dsp->sampleBuffer, sizeof dsp->sampleBuffer);
    sh_handleByteArray(state, (uint8_t *)&dsp->sampleOffset, sizeof dsp->sampleOffset);
    Cpu *cpu = console->cpu;
    uint32_t fields[] = {
        state->offset, console->cart->type, console->palTiming, fraction,
        cpu->pc | (cpu->k << 16), cpu->a, cpu->x, cpu->y,
        console->cycles, console->cycles >> 32, console->hPos, console->vPos,
        console->ppu->mode, cpu->waiting, console->cart->ramSize, console->dma->channel[1].tableAdr
    };
    _Static_assert(sizeof fields == sizeof header, "probe layout");
    memcpy(header, fields, sizeof header);
    return header;
}

#ifndef __wasm__
int main(int argc, char **argv) {
    unsigned target = argc == 2 ? strtoul(argv[1], NULL, 10) : 0;
    uint32_t length, pads;
    if (fread(&length, 4, 1, stdin) != 1 || length > rom_capacity() ||
        fread(input, 1, length, stdin) != length || !load_rom(length)) return 1;
    while (fread(&pads, 4, 1, stdin) == 1) {
        if (target == 1) {
            unsigned n = trace_frame(pads, pads >> 16);
            return fwrite(steps, sizeof *steps, n, stdout) == n ? 0 : 2;
        }
        uint32_t count = run_frame(pads, pads >> 16);
        if (target) { target--; continue; }
        snapshot();
        if (!fwrite(&count, 4, 1, stdout) ||
            !fwrite(header, sizeof header, 1, stdout) ||
            !fwrite(state->data, state->offset, 1, stdout) ||
            !fwrite(pixels, sizeof pixels, 1, stdout) ||
            !fwrite(pcm, count * 4, 1, stdout)) return 2;
    }
    return ferror(stdin) || fflush(stdout);
}
#endif
