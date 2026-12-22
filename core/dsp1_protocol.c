// DSP-1 external transfers. Timing sources and assumptions are in docs/g36.md.
#include "dsp1.h"
#include <stddef.h>

enum { RQM = 0x80, DRS = 0x10, DRC = 0x04 };

typedef struct {
    unsigned inputs, outputs;
    // DSP clocks from completion of each word to the next request.
    uint16_t afterInput[7], afterOutput[4];
} Command;

// Index by primary opcode. Aliases share a schedule, including the three
// matrix banks. Diagnostic timings are provisional. The ROM dump is parked
// after its input, so it never indexes the four-word output buffer.
static const Command commands[64] = {
    [0x00] = {2, 1, {12, 4}, {4}},
    [0x01] = {4, 0, {13, 4, 4, 137}, {0}},
    [0x02] = {7, 4, {11, 2, 2, 3, 3, 4, 839}, {2, 10, 5, 5}},
    [0x03] = {3, 3, {13, 4, 7}, {5, 5, 4}},
    [0x04] = {2, 2, {12, 34}, {3, 4}},
    [0x06] = {3, 3, {12, 4, 596}, {3, 2, 4}},
    [0x08] = {3, 2, {14, 4, 4}, {2, 4}},
    [0x0a] = {1, 4, {211}, {3, 3, 3, 200}},
    [0x0b] = {3, 1, {15, 4, 7}, {4}},
    [0x0c] = {3, 2, {12, 3, 37}, {2, 4}},
    [0x0d] = {3, 3, {14, 4, 7}, {5, 5, 4}},
    [0x0e] = {2, 2, {11, 203}, {4, 4}},
    [0x0f] = {1, 1, {4}, {4}},
    [0x10] = {2, 2, {13, 73}, {2, 4}},
    [0x14] = {6, 3, {14, 2, 2, 2, 2, 406}, {2, 4, 4}},
    [0x18] = {4, 1, {12, 4, 4, 8}, {4}},
    [0x1c] = {6, 3, {13, 3, 2, 2, 2, 107}, {6, 2, 4}},
    [0x1f] = {1, 1024, {4}, {0}},
    [0x28] = {3, 1, {15, 4, 127}, {4}},
    [0x2f] = {1, 1, {4}, {4}},
};

static unsigned primary(uint8_t op) {
    // Preserve the actual byte in state for bank selection and variants.
    static const uint8_t family[16] = {
        0x00, 0x01, 0x02, 0x03, 0x04, 0x01, 0x06, 0x0f,
        0x08, 0x0d, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f
    };
    switch (op & 15) {
        case 0: case 4: case 12: return op & 0x1f;
        case 7: case 15: return (op & 0x10) ? 0x1f : (op | 0x08);
        case 8: return op == 0x38 ? 0x18 : op;
        default: return family[op & 15];
    }
}

void dsp1_reset(Cart *c) {
    *(Dsp1 *)c->deviceState = (Dsp1){.dr = 0x80};
}

// Only reset clears persistent registers. Returning to command mode
// after the last result (or a write-only command) preserves all banks.
static void finish(Dsp1 *d) {
    d->dr = 0x80;
    d->stage = DSP1_IDLE;
    d->command = d->index = 0;
    d->high = false;
    for (unsigned i = 0; i < 7; ++i) d->input[i] = 0;
    for (unsigned i = 0; i < 4; ++i) d->output[i] = 0;
}

uint8_t dsp1_status(const Dsp1 *d) {
    switch (d->stage) {
        case DSP1_IDLE: return RQM | DRC;
        case DSP1_DECODE: case DSP1_FROZEN: return DRC;
        case DSP1_INPUT: case DSP1_OUTPUT: return RQM | (d->high ? DRS : 0);
        default: return 0;
    }
}

static void wait_clocks(Cart *c, uint8_t stage, unsigned clocks) {
    Dsp1 *d = c->deviceState;
    d->stage = stage;
    // Free-running 7.6 MHz oscillator aligned to reset. Convert to the first
    // master clock reaching the target DSP edge. Reduce before multiplying
    // so the phase remains exact even after long play or a restored save.
    uint64_t now = c->snes->cycles;
    uint64_t master = c->snes->palTiming ? 21281370 : 236250000;
    uint64_t dsp = c->snes->palTiming ? 7600000 : 7600000 * 11;
    uint64_t phase = (now % master) * dsp % master;
    cart_schedule(c, now + (clocks * master - phase + dsp - 1) / dsp);
}

static bool execute(Dsp1 *d) {
    unsigned op = primary(d->command);
    switch (op) {
        case 0x00: {
            int32_t product = dsp1_signed(d->input[0]) * dsp1_signed(d->input[1]);
            // Select bits 15..30 even for negative, non-integral products.
            d->output[0] = ((uint32_t)product >> 15) + (d->command == 0x20);
            return true;
        }
        case 0x08: {
            // Sum of squares in the double-length format, low word first.
            uint32_t sum = 0;
            for (unsigned i = 0; i < 3; ++i) {
                int32_t x = dsp1_signed(d->input[i]);
                sum += (uint32_t)(x * x);
            }
            d->output[0] = sum << 1;
            d->output[1] = sum >> 15;
            return true;
        }
        case 0x0f: d->output[0] = 0; return true; // memory test passes
        case 0x2f: d->output[0] = 0x0101; return true; // DSP-1B
#ifdef DSP1_PROJECTION
        case 0x02: case 0x06: case 0x0a: case 0x0e:
            dsp1_projection(d, op);
            return true;
#endif
#ifdef DSP1_TRANSFORMS
        case 0x01: case 0x03: case 0x0b: case 0x0d: case 0x14: case 0x1c:
            return dsp1_transform(d, op);
#endif
#ifdef DSP1_MATH
        default: return dsp1_math(d, op);
#else
        default: return false;
#endif
    }
}

void dsp1_sync(Cart *c, uint64_t now) {
    // The host disarms a due deadline before dispatch. Ordinary bus accesses
    // and end-of-frame syncs must never promote a command prematurely.
    (void)now;
    if (c->snes->cartEvent != UINT64_MAX) return;
    Dsp1 *d = c->deviceState;
    switch (d->stage) {
        case DSP1_DECODE: case DSP1_NEXT_INPUT:
            d->stage = DSP1_INPUT;
            break;
        case DSP1_EXECUTE:
            if (!execute(d)) {
                d->stage = DSP1_UNIMPLEMENTED;
                break;
            }
            d->index = 0;
            if (!commands[primary(d->command)].outputs) {
                finish(d);
                break;
            }
            // fall through
        case DSP1_NEXT_OUTPUT:
            d->dr = d->output[d->index];
            d->stage = DSP1_OUTPUT;
            break;
        case DSP1_FINISH:
            finish(d);
            break;
    }
}

uint8_t dsp1_transfer(Cart *c, bool write, uint8_t value) {
    Dsp1 *d = c->deviceState;
    uint8_t byte = d->high ? d->dr >> 8 : d->dr;
    if (d->stage == DSP1_IDLE) {
        if (write && value < 0x40) {
            d->index = 0;
            d->high = false;
            d->dr = d->command = value;
            if ((value & 15) == 10 && value != 0x0a) d->stage = DSP1_FROZEN;
            else wait_clocks(c, DSP1_DECODE, 6);
        }
        return byte;
    }
    if (d->stage != DSP1_INPUT && d->stage != DSP1_OUTPUT) return byte;

#ifdef DSP1_SYNC_ROW
    // Also recognize an entire raster row discarded with eight $80 writes.
    // A read, or any other byte, rules out this synchronization sequence.
    // See docs/g40.md for the evidence and limits of this compatibility rule.
    if (d->stage == DSP1_OUTPUT && d->command == 0x0a) {
        bool first = !d->index && !d->high;
        d->syncRow = (first || d->syncRow) && write && value == 0x80;
    }
#endif
    // Reads and writes share the same parallel data register and byte phase.
    // Writing during output drains that byte. Reading during input clocks
    // the existing byte back in. $80 is a legal parameter byte.
    if (write) d->dr = d->high ? (d->dr & 255) | (value << 8) : (d->dr & 0xff00) | value;
    d->high = !d->high;
    if (d->high) return byte;

    const Command *spec = &commands[primary(d->command)];
    unsigned i = d->index++;
    if (d->stage == DSP1_INPUT) {
        d->input[i] = d->dr;
        wait_clocks(c, d->index == spec->inputs ? DSP1_EXECUTE : DSP1_NEXT_INPUT,
                    spec->afterInput[i]);
    } else if (d->index < spec->outputs) {
        wait_clocks(c, DSP1_NEXT_OUTPUT, spec->afterOutput[i]);
    } else if (d->command == 0x0a) {
        // Replace the final raster word with $8000 to end the stream.
        bool stop = write && d->dr == 0x8000;
#ifdef DSP1_SYNC_ROW
        stop |= d->syncRow;
        d->syncRow = false;
#endif
        if (stop) wait_clocks(c, DSP1_FINISH, 7);
        else {
            ++d->input[0];
            wait_clocks(c, DSP1_EXECUTE, spec->afterOutput[i]);
        }
    } else {
        wait_clocks(c, DSP1_FINISH, spec->afterOutput[i]);
    }
    return byte;
}

void dsp1_state(Cart *c, StateHandler *sh) {
    Dsp1 *d = c->deviceState;
#ifdef DSP1_PROJECTION
    sh_handleBools(sh, &d->configured, NULL);
    sh_handleWordArray(sh, d->parameters, 7);
    if (!sh->saving) dsp1_camera_restore(d);
#endif
#ifdef DSP1_TRANSFORMS
    for (unsigned i = 0; i < 3; ++i) sh_handleWordArray(sh, d->matrix[i], 9);
#endif
#ifdef DSP1_SYNC_ROW
    sh_handleBools(sh, &d->syncRow, NULL);
#endif
    sh_handleWords(sh, &d->dr, NULL);
    sh_handleWordArray(sh, d->input, 7);
    sh_handleWordArray(sh, d->output, 4);
    sh_handleBytes(sh, &d->command, &d->stage, &d->index, NULL);
    sh_handleBools(sh, &d->high, NULL);
    if (!sh->saving) {
        // Never allow an imported cursor to index outside either buffer.
        const Command *spec = &commands[primary(d->command & 63)];
        bool input = d->stage == DSP1_DECODE || d->stage == DSP1_INPUT ||
                     d->stage == DSP1_NEXT_INPUT;
        bool output = d->stage == DSP1_OUTPUT || d->stage == DSP1_NEXT_OUTPUT;
        if (d->command >= 64 || d->stage > DSP1_UNIMPLEMENTED ||
            (input && d->index >= spec->inputs) ||
            (output && (d->index >= spec->outputs || spec->outputs > 4))) {
            dsp1_reset(c);
            cart_schedule(c, UINT64_MAX);
        }
    }
}

#ifdef DSP1_SYNC_ROW
// The version 6 device is last in the LakeSnes section. Validate its
// transfer state before snes_loadState can mutate WRAM, SRAM or the clock.
// Offsets are serialized byte counts, never C struct sizes.
static uint64_t saved_time(const uint8_t *p) {
    uint64_t value = 0;
    for (unsigned i = 0; i < 8; ++i) value |= (uint64_t)p[i] << (8 * i);
    return value;
}

bool dsp1_valid_state(const uint8_t *state, unsigned length) {
    enum {
        CYCLES = 29 + 10 + 3 + 12 * 2 + 2 * 4, // header, flags, bytes, words, ints
        CAMERA = 1 + 7 * 2, BANKS = 3 * 9 * 2, PORT = 12 * 2 + 4,
        DEVICE = CAMERA + BANKS + 1 + PORT
    };
    if (length < CYCLES + 8 + 9 + DEVICE) return false;
    const uint8_t *base = state + length - DEVICE;
    const uint8_t *cursor = state + length - 4;
    unsigned op = cursor[0], stage = cursor[1], index = cursor[2], high = cursor[3];
    unsigned sync = base[CAMERA + BANKS];
    if (base[-1] || base[0] > 1 || sync > 1 || high > 1 || op >= 64) return false;
    if (high && stage != DSP1_INPUT && stage != DSP1_OUTPUT) return false;
    if (sync && (op != 10 || (stage != DSP1_OUTPUT && stage != DSP1_NEXT_OUTPUT) ||
                 (!index && !high))) return false;

    const Command *spec = &commands[primary(op)];
    bool frozen = (op & 15) == 10 && op != 10;
    if (frozen != (stage == DSP1_FROZEN)) return false;
    unsigned clocks = 0;
    switch (stage) {
        case DSP1_IDLE:
            if (op || index) return false;
            break;
        case DSP1_FROZEN:
            if (index) return false;
            break;
        case DSP1_DECODE:
            if (index) return false;
            clocks = 6;
            break;
        case DSP1_INPUT:
            if (index >= spec->inputs) return false;
            break;
        case DSP1_NEXT_INPUT:
            if (!index || index >= spec->inputs) return false;
            clocks = spec->afterInput[index - 1];
            break;
        case DSP1_EXECUTE:
            if (op == 10 && index == 4) clocks = spec->afterOutput[3];
            else if (index && index == spec->inputs) clocks = spec->afterInput[index - 1];
            else return false;
            break;
        case DSP1_OUTPUT:
        case DSP1_NEXT_OUTPUT:
            if (index >= spec->outputs || spec->outputs > 4) return false;
            if (stage == DSP1_NEXT_OUTPUT) {
                if (!index) return false;
                clocks = spec->afterOutput[index - 1];
            }
            break;
        case DSP1_FINISH:
            if (!index || index != spec->outputs || index > 4) return false;
            clocks = op == 10 ? 7 : spec->afterOutput[index - 1];
            break;
        case DSP1_UNIMPLEMENTED:
            if (primary(op) != 0x1f || index != spec->inputs) return false;
            break;
        default: return false;
    }
    uint64_t deadline = saved_time(base - 9);
    if (!clocks) return deadline == UINT64_MAX;
    uint64_t now = saved_time(state + CYCLES);
    // Fewer than three master clocks per DSP tick in either region.
    return deadline != UINT64_MAX && deadline > now && deadline - now <= 3 * clocks;
}
#endif
