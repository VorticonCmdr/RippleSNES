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
#ifdef DSP1_TRANSFORMS
            case 0x01: case 0x05: case 0x11: case 0x15:
            case 0x21: case 0x25: case 0x31: case 0x35:
                break; // Write-only attitude commands.
            case 0x0b: case 0x1b: case 0x2b: case 0x3b:
                assert(!get(s));
                break;
            case 0x03: case 0x13: case 0x23: case 0x33:
            case 0x09: case 0x19: case 0x29: case 0x39:
            case 0x0d: case 0x1d: case 0x2d: case 0x3d:
                assert(!get(s) && !get(s) && !get(s));
                break;
            case 0x14: case 0x34:
                assert(get(s) == 1 && get(s) == 32767 && get(s) == 1);
                break;
            case 0x1c: case 0x3c:
                assert(get(s) == 0xc001 && get(s) == 0xc000 && get(s) == 0x4000);
                break;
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

#ifdef DSP1_TRANSFORMS
static void begin_command(Snes *s, unsigned command) {
    assert(status(s) == 0x84);
    snes_write(s, DATA, command);
    wait_ready(s);
}

static void matrix_state(Snes *s) {
    snes_reset(s, true);
    Dsp1 *d = s->cart->deviceState;
    for (unsigned bank = 0; bank < 3; ++bank) {
        begin_command(s, 1 + 16 * bank);
        put(s, 32767);
        put(s, 0);
        put(s, 0);
        put(s, 0);
        // Identity orientation includes the half scale and two Q15 products.
        for (unsigned i = 0; i < 9; ++i)
            assert(d->matrix[bank][i] == (i % 4 ? 0 : 16381));
    }
    begin_command(s, 0x15); // B, quarter turn around Z
    put(s, 32767);
    put(s, 16384);
    put(s, 0);
    snes_write(s, DATA, 0);
    save_restore(s);
    assert(status(s) == 0x90 && d->matrix[1][0] == 16381);
    snes_write(s, DATA, 0);
    snes_runCycles(s, 100);
    assert(!status(s) && d->matrix[1][0] == 16381);
    save_restore(s);
    assert(!status(s) && d->matrix[1][0] == 16381);
    wait_ready(s);
    assert(status(s) == 0x84 && !d->matrix[1][0]);
    assert(d->matrix[0][0] == 16381 && d->matrix[2][0] == 16381);

    begin_command(s, 0x19);
    put(s, 12000);
    put(s, -7000);
    put(s, 3100);
    assert(get(s) == 3499);
    unsigned low = snes_read(s, DATA);
    save_restore(s);
    assert(status(s) == 0x90 && (low | (snes_read(s, DATA) << 8)) == 5998);
    wait_ready(s);
    assert(get(s) == 1549);

    // Zero rates leave the Euler angles unchanged even at a singularity.
    for (unsigned i = 0; i < 3; ++i) {
        begin_command(s, 0x14);
        put(s, -123);
        put(s, i * 16384);
        put(s, 5678);
        for (unsigned j = 0; j < 3; ++j) put(s, 0);
        assert(get(s) == (uint16_t)-123 && get(s) == i * 16384 && get(s) == 5678);
    }

    // Cancel an in-flight replacement. Neither reset can resurrect a bank.
    for (unsigned hard = 0; hard < 2; ++hard) {
        begin_command(s, 1);
        put(s, 32767);
        for (unsigned i = 0; i < 3; ++i) put(s, 0);
        begin_command(s, 1);
        for (unsigned i = 0; i < 3; ++i) put(s, 1234);
        snes_write(s, DATA, 0);
        snes_write(s, DATA, 0);
        assert(s->cartEvent != UINT64_MAX);
        snes_reset(s, hard);
        snes_runCycles(s, 500);
        assert(status(s) == 0x84 && s->cartEvent == UINT64_MAX);
        for (unsigned b = 0; b < 3; ++b)
            for (unsigned i = 0; i < 9; ++i) assert(!d->matrix[b][i]);
    }
    puts("PASS identity, bank isolation, deferred write, partial state, zero rates and both resets");
}
#endif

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
        assert(at >= s->cycles && at < 1800);
        unsigned delta = at - s->cycles;
        // snes_runCycles adds the 40-clock refresh internally.
        if (s->cycles < 536 && at >= 576) delta -= 40;
        if (delta) snes_runCycles(s, delta);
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
#ifdef DSP1_TRANSFORMS
    matrix_state(s);
#endif
}
