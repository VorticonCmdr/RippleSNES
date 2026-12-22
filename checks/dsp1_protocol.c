#include "dsp1.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

enum { DATA = 0x6000, STATUS = 0x7000 };

static unsigned status(Snes *s) {
    return snes_read(s, STATUS);
}

static void wait_ready(Snes *s) {
    unsigned ticks = 0;
    while (s->cartEvent != UINT64_MAX && ++ticks < 1500) snes_runCycles(s, 2);
    assert(s->cartEvent == UINT64_MAX && !s->cart->irq);
}

static void put(Snes *s, uint16_t word) {
    assert(status(s) == 0x80);
    snes_write(s, DATA, word);
    assert(status(s) == 0x90);
    snes_write(s, DATA + 1, word >> 8);
    assert(!status(s));
    wait_ready(s);
}

static unsigned get(Snes *s) {
    assert(status(s) == 0x80);
    unsigned word = snes_read(s, DATA);
    assert(status(s) == 0x90);
    word |= snes_read(s, DATA + 1) << 8;
    assert(!status(s));
    wait_ready(s);
    return word;
}

static void save_restore(Snes *s) {
    int length = snes_saveState(s, NULL);
    uint8_t *save = malloc(length);
    uint64_t edge = s->cartEvent, cycles = s->cycles;
    assert(snes_saveState(s, save) == length);
    snes_reset(s, true);
    assert(status(s) == 0x84 && s->cartEvent == UINT64_MAX);
    assert(snes_loadState(s, save, length));
    assert(s->cartEvent == edge && s->cycles == cycles);
    free(save);
}

static void partial(Snes *s) {
    snes_reset(s, true);
    snes_write(s, DATA, 0);
    save_restore(s);
    assert(status(s) == 4);
    snes_write(s, DATA, 0xff);
    assert(snes_read(s, DATA) == 0);
    wait_ready(s);
    snes_write(s, DATA, 0x80);
    save_restore(s);
    assert(status(s) == 0x90);
    snes_write(s, DATA, 0x40);
    save_restore(s);
    snes_write(s, DATA, 0xff); // early data writes do not replace the first word
    wait_ready(s);
    snes_write(s, DATA, 0);
    snes_write(s, DATA, 0xc0);
    save_restore(s);
    assert(status(s) == 0 && snes_read(s, DATA) == 0);
    wait_ready(s);
    assert(snes_read(s, DATA) == 0xc0); // $4080 * $c000 -> $dfc0
    save_restore(s);
    assert(status(s) == 0x90 && snes_read(s, DATA) == 0xdf);
    save_restore(s);
    assert(status(s) == 0);
    wait_ready(s);
    assert(status(s) == 0x84 && snes_read(s, DATA) == 0x80);

    // A read instead of a write still consumes one existing DR byte.
    snes_write(s, DATA, 0);
    wait_ready(s);
    assert(snes_read(s, DATA) == 0 && status(s) == 0x90);
    snes_write(s, DATA, 0x40);
    wait_ready(s);
    put(s, 0x4000);
    assert(get(s) == 0x2000);

    // All-ones, zero and $80 are ordinary data bytes during word transfer.
    for (unsigned repeat = 0; repeat < 3; ++repeat) {
        snes_write(s, DATA, 0x08);
        wait_ready(s);
        put(s, 0xffff);
        put(s, 0);
        put(s, 0x8000);
        assert(snes_read(s, DATA) == 2 && snes_read(s, DATA) == 0);
        save_restore(s);
        wait_ready(s);
        if (repeat == 1) put(s, 0); // discard the final output word by writing
        else assert(get(s) == 0x8000);
        assert(status(s) == 0x84);
    }
    puts("PASS timed and partial-word state, premature transfers, discard and repeated requests");
}

static void damaged_cursor(Snes *s) {
    snes_reset(s, true);
    snes_write(s, DATA, 0);
    int length = snes_saveState(s, NULL);
    uint8_t *save = malloc(length);
    assert(snes_saveState(s, save) == length);
    // The device payload ends with command, stage, word index and byte phase.
    assert(save[length - 3] == DSP1_DECODE);
    save[length - 2] = 255;
    assert(snes_loadState(s, save, length));
    free(save);
    assert(status(s) == 0x84 && s->cartEvent == UINT64_MAX);
    puts("PASS invalid saved word index resets the device and cancels its deadline");
}

static void opcodes(Snes *s) {
    // Word counts in numeric opcode order, excluding the three freeze codes.
    static const char lengths[] = "2473243133133321" "2473643143036321"
                                  "2473243133033321" "2473643143036321";
    for (unsigned op = 0; op < 256; ++op) {
        snes_reset(s, true);
        snes_write(s, DATA, op);
        if (op >= 64) {
            assert(status(s) == 0x84 && s->cartEvent == UINT64_MAX);
            continue;
        }
        assert(status(s) == 4);
        wait_ready(s);
        unsigned n = lengths[op] - '0';
        if (!n) {
            snes_write(s, DATA, 0x80);
            assert(status(s) == 4 && s->cartEvent == UINT64_MAX);
            continue;
        }
        for (unsigned i = 0; i < n; ++i) put(s, i == 0 ? 0x8000 : 0x4000);
        switch (op) {
            case 0x00: assert(get(s) == 0xc000); break;
            case 0x20: assert(get(s) == 0xc001); break;
            case 0x08: assert(!get(s) && get(s) == 0xc000); break;
#ifdef DSP1_MATH
            case 0x04: case 0x24: assert(get(s) == 0 && get(s) == 0xc000); break;
            case 0x0c: case 0x2c: assert(get(s) == 0xc000 && get(s) == 0xc000); break;
            case 0x10: case 0x30: assert(get(s) == 0xc000 && get(s) == 0xc001); break;
            case 0x18: case 0x38: assert(get(s) == 0xa000 + (op == 0x38)); break;
            case 0x28: assert(get(s) == 20165); break;
#endif
            case 0x07: case 0x0f: assert(!get(s)); break;
            case 0x27: case 0x2f: assert(get(s) == 0x101); break;
            default:
                assert(!status(s) && ((Dsp1 *)s->cart->deviceState)->stage == DSP1_UNIMPLEMENTED);
                continue;
        }
        assert(status(s) == 0x84);
    }
    puts("PASS 256 command bytes, aliases, word counts, unsupported operations and reset recovery");
}

// G39 will compute real coefficients. Inject a synthetic ready row here to
// check the bus boundary alone, including a natural D value of $8000.
static void raster(Snes *s) {
    for (unsigned stop = 0; stop < 2; ++stop) {
        snes_reset(s, true);
        Dsp1 *d = s->cart->deviceState;
        *d = (Dsp1){.command = 10, .stage = DSP1_OUTPUT, .dr = 1,
                    .input = {42}, .output = {1, 2, 3, 0x8000}};
        for (unsigned i = 1; i < 4; ++i) assert(get(s) == i);
        if (stop) {
            put(s, 0x8000);
            assert(status(s) == 0x84);
        } else {
            assert(get(s) == 0x8000 && d->input[0] == 43 && d->stage == DSP1_UNIMPLEMENTED);
        }
    }
    puts("PASS synthetic raster repeat and explicit last-word abort");
}

#ifdef DSP1_MATH
// The large arithmetic corpus reuses the Snes9x adapter's byte stream.
// Advance to each request using the device's actual scheduled event.
void math_vectors(Snes *s) {
    unsigned at, arg;
    char op;
    snes_reset(s, true);
    while (scanf("%u %c %u", &at, &op, &arg) == 3) {
        wait_ready(s);
        assert(status(s) & 0x80);
        if (op == 'W') snes_write(s, DATA, arg);
        else {
            assert(op == 'D' && ((Dsp1 *)s->cart->deviceState)->stage == DSP1_OUTPUT);
            printf("%u D %u\n", at, snes_read(s, DATA));
        }
    }
    wait_ready(s);
    assert(status(s) == 0x84);
}
#endif

// Replay a schedule generated independently from manual cycle counts.
static void replay(Snes *s) {
    unsigned at, arg;
    char op;
    while (scanf("%u %c %u", &at, &op, &arg) == 3) {
        if (op == 'R') {
            s->palTiming = arg;
            snes_reset(s, true);
            continue;
        }
        assert(at >= s->cycles && at < 1024);
        if (at != s->cycles) snes_runCycles(s, at - s->cycles);
        assert(s->cycles == at);
        if (op == 'W') snes_write(s, DATA, arg);
        else printf("%u %c %u\n", at, op, snes_read(s, op == 'S' ? STATUS : DATA));
    }
}

void protocol_tests(Snes *s, bool trace) {
    if (trace) {
        replay(s);
        return;
    }
    partial(s);
    damaged_cursor(s);
    opcodes(s);
    raster(s);
}
