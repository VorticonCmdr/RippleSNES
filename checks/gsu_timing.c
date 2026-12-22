#include "gsu.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static unsigned steps, stops, plots, reads;
static uint64_t edges[64];

bool observe(Cart *c) {
    Gsu *g = c->deviceState;
    uint64_t time = g->timing.at;
    bool pixel = g->pipeline == 0x4c, read = g->sfr & 0x100;
    if (!gsu_step(c)) return false;
    if (pixel) {
        if (read) reads++;
        else plots++;
    }
    if (steps < 64) edges[steps] = time;
    steps++;
    if (!(g->sfr & GSU_GO)) stops++;
    return true;
}

static Snes *board(const char *path) {
    unsigned length = 0x80000;
    uint8_t *rom = calloc(1, 0x200200);
    if (path) {
        FILE *f = fopen(path, "rb");
        assert(f);
        length = fread(rom, 1, 0x200200, f);
        assert(fgetc(f) == EOF && !ferror(f));
        fclose(f);
    } else {
        rom[0] = 0x78;
        rom[0x7fd5] = 0x20;
        rom[0x7fd6] = 0x13;
        rom[0x7fd7] = 9;
        rom[0x7fdc] = rom[0x7fdd] = 0xff;
        rom[0x7ffd] = 0x80;
    }
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, length) && s->cart->type == 5);
    free(rom);
    steps = stops = 0;
    return s;
}

static void reset(Snes *s, bool fast) {
    snes_reset(s, true);
    assert(!s->cycles && s->cartEvent == UINT64_MAX);
    snes_write(s, 0x3039, fast);
    steps = stops = 0;
}

static void cached(Snes *s, const uint8_t code[16], unsigned grants) {
    for (unsigned i = 0; i < 16; ++i) snes_write(s, 0x3100 + i, code[i]);
    snes_write(s, 0x303a, grants);
    snes_write(s, 0x301f, 0);
}

static void trace(unsigned count, const uint64_t *expected) {
    assert(steps == count && stops == 1);
    for (unsigned i = 0; i < count; ++i) {
        if (edges[i] != expected[i])
            fprintf(stderr, "step %u expected %llu, got %llu\n", i,
                    (unsigned long long)expected[i], (unsigned long long)edges[i]);
        assert(edges[i] == expected[i]);
    }
}

// Save at a specific bus edge, compare the complete console after running
// forward, then repeat one host tick at a time from the saved state.
void replay(Snes *s, unsigned clocks) {
    unsigned size = snes_saveState(s, NULL);
    uint8_t *start = malloc(size), *end = malloc(size), *again = malloc(size);
    assert(snes_saveState(s, start) == size);
    snes_runCycles(s, clocks);
    assert(snes_saveState(s, end) == size);
    assert(snes_loadState(s, start, size));
    for (unsigned i = 0; i < clocks; i += 2) snes_runCycles(s, 2);
    assert(snes_saveState(s, again) == size && !memcmp(end, again, size));
    free(start);
    free(end);
    free(again);
}

#ifdef GSU_BATCH
// A masked IRQ still wakes WAI. Have the first instruction after the wait
// latch the beam, then compare frame batching with individual CPU calls.
static void wake(Snes *s) {
    for (unsigned fast = 0; fast < 2; ++fast) {
        for (unsigned length = 1; length <= 14; ++length) {
            uint8_t kernel[16] = {0};
            memset(kernel, 1, length); // NOPs followed by STOP
            unsigned expected = 0;
            for (unsigned batch = 0; batch < 2; ++batch) {
                reset(s, fast);
                cpu_runOpcode(s->cpu); // reset vector
                assert(s->cpu->i && s->clockEvent > s->hPos + 60);
                s->cpu->waiting = true;
                s->cpu->pc = 0x1000;
                memcpy(s->ram + 0x1000, (uint8_t[]){0xad, 0x37, 0x21, 0xdb}, 4);
                cached(s, kernel, 0);
                if (batch) snes_runFrame(s);
                else while (!s->cpu->stopped && s->cycles < 512) cpu_runOpcode(s->cpu);
                assert(s->cpu->stopped && s->cart->irq && s->ppu->countersLatched);
                if (batch) assert(s->ppu->hCount == expected && !s->ppu->vCount);
                else expected = s->ppu->hCount;
            }
        }
    }
    puts("PASS WAI wake on Super FX STOP against six-clock idle steps at both speeds");
}
#endif

static void clocks(Snes *s) {
    Gsu *g = s->cart->deviceState;
    for (unsigned fast = 0; fast < 2; ++fast) {
        unsigned k = fast ? 1 : 2, m = fast ? 5 : 6;
        // IWT R1,1234 / INC R1 / STOP. Count the priming fetch and the
        // discarded post-STOP byte. Five-clock fetches retain their phase.
        const uint8_t code[16] = {0xf1,0x34,0x12,0xd1,0,0xd2};
        reset(s, fast);
        memcpy(s->cart->rom, code, 16);
        snes_write(s, 0x303a, GSU_RON);
        snes_write(s, 0x301f, 0x80);
        snes_runCycles(s, 6 * m - 2);
        assert(!s->cart->irq && (snes_read(s, 0x3030) & GSU_GO));
        snes_runCycles(s, 2);
        trace(4, (uint64_t[]){m, 4*m, 5*m, 6*m});
        assert(g->r[1] == 0x1235 && !g->r[2] && s->cpu->irqWanted);
        assert(!(snes_read(s, 0x3030) & GSU_GO));
        assert(snes_read(s, 0x3031) == 128 && !s->cpu->irqWanted);
        assert(s->cartEvent == UINT64_MAX);

        reset(s, fast);
        snes_write(s, 0x3037, 0x80);
        cached(s, code, 0);
        snes_runCycles(s, 6 * k);
        trace(4, (uint64_t[]){k, 4*k, 5*k, 6*k});
        assert(!s->cart->irq && !s->cpu->irqWanted && g->r[1] == 0x1235);

        reset(s, fast);
        snes_write(s, 0x303a, GSU_RON);
        snes_write(s, 0x3030, GSU_GO);
        snes_runCycles(s, 16 * m - 2);
        assert(!steps && !g->valid && g->timing.fill == 15);
        snes_runCycles(s, 2);
        assert(g->valid == 1 && g->pipeline == 0xf1 && !g->timing.fill);
        snes_write(s, 0x303a, 0);
        snes_runCycles(s, 12);
        trace(4, (uint64_t[]){16*m, 16*m+3*k, 16*m+4*k, 16*m+5*k});

        // The first chip ignores the MS speed selection on this path.
        for (unsigned ms = 0; ms < 2; ++ms) {
            reset(s, fast);
            snes_write(s, 0x3037, ms * 32);
            cached(s, (uint8_t[16]){0x81,0x9f,0}, 0);
            snes_runCycles(s, 12*k);
            trace(4, (uint64_t[]){k, 3*k, 11*k, 12*k});
        }
    }
    puts("PASS timed fetch, operands, cache fill, multiply, STOP and IRQ at both clocks");
}

static void arbitration(Snes *s) {
    Gsu *g = s->cart->deviceState;
    reset(s, false);
    memset(s->cart->ram, 0, 32);
    s->cart->ram[0] = 0xd1;
    snes_write(s, 0x3034, 0x70);
    snes_write(s, 0x303a, GSU_RAN);
    snes_write(s, 0x301f, 0);
    snes_runCycles(s, 12);
    // The second byte completed on this very edge. CPU writes after
    // reclaiming RAM can only affect the rest of the line.
    snes_write(s, 0x303a, 0);
    snes_write(s, 0x700001, 0xd2);
    snes_write(s, 0x700002, 0xd3);
    snes_runCycles(s, 16);
    assert(!g->valid && g->timing.fill == 2 && s->cartEvent == UINT64_MAX);
    snes_write(s, 0x303a, GSU_RAN);
    snes_runCycles(s, 30);
    assert(g->timing.fill == 7);
    replay(s, 64);
    assert(g->valid && g->r[1] == 1 && !g->r[2] && !g->r[3]);
    assert(!g->cache[1] && g->cache[2] == 0xd3);

    // Entry in the middle of a cold line bypasses it. Revoke the grant
    // just before the second operand of IWT, then change both operands.
    reset(s, false);
    memcpy(s->cart->ram + 1, (uint8_t[]){0xf1,0x12,0x34,0,1}, 5);
    snes_write(s, 0x3034, 0x70);
    snes_write(s, 0x303a, GSU_RAN);
    snes_write(s, 0x301e, 1);
    snes_write(s, 0x301f, 0);
    snes_runCycles(s, 16);
    snes_write(s, 0x303a, 0);
    snes_runCycles(s, 4);
    assert(!g->valid && g->timing.index == 1 && !g->r[1]);
    snes_write(s, 0x700002, 0xff);
    snes_write(s, 0x700003, 0x56);
    snes_write(s, 0x303a, GSU_RAN);
    snes_runCycles(s, 18);
    assert(g->r[1] == 0x5612 && !g->valid && s->cart->irq);
    // CPU sees the regular ROM byte at STOP, even on the completion tick.
    reset(s, false);
    s->cart->rom[0] = 0;
    snes_write(s, 0x303a, GSU_RON);
    snes_write(s, 0x301f, 0x80);
    snes_runCycles(s, 10);
    assert(snes_read(s, 0x8001) == 1);
    snes_runCycles(s, 2);
    assert(snes_read(s, 0x8001) == s->cart->rom[1] && s->cart->irq);

    // With H-timer match at H=4, the host latches its IRQ on clock 6,
    // the same tick as STOP. Acknowledge in both orders.
    for (unsigned first = 0; first < 2; ++first) {
        reset(s, false);
        snes_write(s, 0x4207, 1);
        snes_write(s, 0x4208, 0);
        snes_write(s, 0x4200, 0x10);
        cached(s, (uint8_t[16]){1,0}, 0);
        snes_runCycles(s, 4);
        assert(!s->inIrq && !s->cart->irq);
        snes_runCycles(s, 2);
        assert(s->inIrq && s->cart->irq && s->cpu->irqWanted);
        assert(snes_read(s, first ? 0x3031 : 0x4211) & 128);
        assert(s->cpu->irqWanted);
        assert(snes_read(s, first ? 0x4211 : 0x3031) & 128);
        assert(!s->cpu->irqWanted);
    }

    // A forced stop cancels in-flight events without synthesizing IRQ.
    reset(s, false);
    cached(s, (uint8_t[16]){0xd1,0}, 0);
    snes_runCycles(s, 2);
    snes_write(s, 0x3030, 0);
    snes_runCycles(s, 50);
    assert(!g->valid && !g->r[1] && !s->cart->irq && s->cartEvent == UINT64_MAX);
    puts("PASS partial fills, denied operand, same-edge CPU access, simultaneous IRQs and forced stop");
}

static void buffers(Snes *s) {
    Gsu *g = s->cart->deviceState;
    reset(s, false);
    s->cart->rom[0x1234] = 0x9b;
    cached(s, (uint8_t[16]){0xfe,0x34,0x92,0xd1,0xef,0}, GSU_RON);
    snes_runCycles(s, 18);
    assert((g->sfr & GSU_R) && !g->r[0] && g->r[1] == 1);
    snes_runCycles(s, 2);
    assert(!(g->sfr & GSU_R) && g->r[0] == 0x9b);
    snes_runCycles(s, 2);
    trace(5, (uint64_t[]){2,8,10,20,22});

    // A denied ROM fetch stays pending while cached code can run.
    reset(s, false);
    cached(s, (uint8_t[16]){0xfe,0x34,0x92,0x13,0xef,0}, 0);
    snes_runCycles(s, 32);
    assert(g->dst == 3 && (g->sfr & GSU_R) && !g->r[3] && s->cartEvent == UINT64_MAX);
    snes_write(s, 0x303a, GSU_RON);
    assert(g->r[3] == 0x9b && !(g->sfr & GSU_R));
    snes_runCycles(s, 2);
    assert(s->cart->irq);

    // R14 written by the host, with a second request before completion.
    reset(s, true);
    snes_write(s, 0x301c, 0x34);
    snes_runCycles(s, 2);
    snes_write(s, 0x301d, 0x92);
    cached(s, (uint8_t[16]){0xef,0}, GSU_RON);
    snes_runCycles(s, 4);
    assert(g->sfr & GSU_R);
    replay(s, 6);
    assert(g->r[0] == 0x9b && s->cart->irq);

    // An odd-address word store drains low byte first, and a following
    // load waits. Reclaim RAM between the two writes and restore mid-load.
    reset(s, false);
    memset(s->cart->ram, 0, 2);
    snes_write(s, 0x3000, 0x78);
    snes_write(s, 0x3001, 0x56);
    snes_write(s, 0x3002, 1);
    cached(s, (uint8_t[16]){0x31,0x12,0x41,0}, GSU_RAN);
    snes_runCycles(s, 8);
    assert(g->timing.writes == 2 && !s->cart->ram[1]);
    snes_runCycles(s, 2);
    assert(g->timing.writes == 1 && s->cart->ram[1] == 0x78);
    snes_write(s, 0x303a, 0);
    snes_runCycles(s, 10);
    assert(!snes_read(s, 0x700000) && !g->r[2] && g->dst == 2);
    snes_write(s, 0x303a, GSU_RAN);
    replay(s, 12);
    assert(s->cart->ram[0] == 0x56 && g->timing.reads == 1 && !g->r[2]);
    replay(s, 10);
    assert(g->r[2] == 0x5678 && s->cart->irq);
    puts("PASS ROM overlap, superseded R14, split RAM words and mid-transfer restore");
}

#ifdef REFERENCE
extern bool reference(Gsu *, uint8_t *, uint8_t *);
extern unsigned reference_ticks(void);

static void compare_ares(Snes *s) {
    // Loop with an increment in the delay slot. Include multiplications
    // on cache hits, where versions 1 and 4 agree with MS clear.
    unsigned compared = 0;
    for (unsigned fast = 0; fast < 2; ++fast) {
        for (unsigned mode = 0; mode < 3; ++mode) {
            reset(s, fast);
            uint8_t code[16] = {0xfc,3,0,0xfd,6,0,0xd1,0x3c,0xd2,0x81,0x9f,0};
            if (mode == 0) {
                code[5] = 0x80;
                code[9] = 0;
            }
            if (mode == 1) cached(s, code, 0x18);
            else {
                memcpy(s->cart->rom, code, 16);
                snes_write(s, 0x303a, 0x18);
                snes_write(s, 0x301f, code[5]);
            }
            Gsu *g = s->cart->deviceState;
            Gsu expected = *g;
            snes_runCycles(s, 300);
            assert(stops == 1 && steps < 64);
            unsigned elapsed = 0;
            for (unsigned i = 0; i < steps; ++i) {
                bool irq = reference(&expected, s->cart->rom, s->cart->ram);
                elapsed += reference_ticks();
                assert(elapsed == edges[i] && irq == (i + 1 == steps));
                compared++;
            }
            assert(!memcmp(expected.r, g->r, sizeof g->r));
            assert(g->sfr == expected.sfr && g->pipeline == expected.pipeline);
        }
    }
    printf("PASS %u ares retirement timestamps across six traces\n", compared);
}
#endif

static void probe(Snes *s) {
#ifdef GSU_PIXELS
    for (unsigned i = 0; i < 600; i++) snes_runFrame(s);
    printf("Local probe: 600 frames, %u steps including priming, %u STOPs, %u PLOT, %u RPIX\n",
           steps, stops, plots, reads);
#else
    Gsu *g = s->cart->deviceState;
    unsigned frames = 0;
    while (frames < 600 && g->pipeline != 0x4c) {
        snes_runFrame(s);
        frames++;
    }
    printf("Local probe: %u frames, %u steps including priming, %u STOPs, pixel reached: %s\n",
           frames, steps, stops, g->pipeline == 0x4c ? "yes" : "no");
#endif
}

static void speed(Snes *s, bool pixels) {
    // Let the original CPU program run its polling loop and print the
    // results. Read the ASCII tile map only after display is enabled.
    for (unsigned i = 0; i < 30; i++) snes_runFrame(s);
    unsigned buttons[] = {8, 128, 1, 2, 4, 2, 1, 6, 4};
    for (unsigned k = 0; k < sizeof buttons / sizeof buttons[0]; k++) {
        if (!pixels && (k == 1 || (k == 8 && !gsu_v4(s->cart->deviceState)))) continue;
        s->input1->currentState = buttons[k];
        for (unsigned i = 0; i < 4; i++) snes_runFrame(s);
        s->input1->currentState = 0;
        for (unsigned i = 0; i < (pixels ? 240 : 120); i++) snes_runFrame(s);
        if (pixels && !k) continue;
        for (int line = 0; line < 28; line++) {
            for (int x = 0; x < 32; x++) {
                unsigned ch = s->ppu->vram[0x1000 + 32 * line + x] & 255;
                putchar(ch >= 32 && ch < 127 ? ch : ' ');
            }
            putchar('\n');
        }
        fflush(stdout);
    }
}

int main(int argc, char **argv) {
    Snes *s = board(argc > 1 ? argv[1] : NULL);
    if (argc == 3) speed(s, !strcmp(argv[2], "pixels"));
    else if (argc == 2) probe(s);
    else {
#ifdef GSU_VARIANTS
        extern void variant_tests(void);
        variant_tests();
#endif
#ifdef GSU_BATCH
        wake(s);
#endif
        clocks(s);
        arbitration(s);
        buffers(s);
#ifdef GSU_PIXELS
        extern void pixel_tests(Snes *);
        pixel_tests(s);
#endif
#ifdef REFERENCE
        compare_ares(s);
#endif
    }
    snes_free(s);
    return 0;
}
