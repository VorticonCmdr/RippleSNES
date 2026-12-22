// G49. Both engines use the same planar row writer. The automatic
// engine consumes packed BW-RAM, the CPU-fed engine takes one byte/pixel.
#include "sa1.h"
#include <stddef.h>
#include <string.h>

static void begin(Cart *c, uint64_t at, bool automatic) {
    Sa1 *d = c->deviceState;
    Sa1Chars *q = &d->chars;
    unsigned config = q->config, size = (config >> 2) & 7;
    *q = (Sa1Chars){ .config = config };
    if ((config & 3) == 3 || (automatic && size > 5)) return;
    unsigned depth = 8 >> (config & 3);
    q->depth = depth;
    q->base = d->dma.destination & 0x7ff & ~(depth * 16 - 1);
    if (automatic) {
        q->automatic = true;
        q->columns = 1u << size;
        q->source = d->dma.source & 0x3ffff & ~(depth * 8 * q->columns - 1);
        q->next = at + 2;
    }
}

void sa1_char_write(Cart *c, unsigned reg, uint8_t v, bool host) {
    Sa1 *d = c->deviceState;
    Sa1Chars *q = &d->chars;
    unsigned control = d->dma.control;
    bool automatic = (control & 0x30) == 0x30;
    bool manual = (control & 0xb0) == 0xa0;
    uint64_t at = sa1_access_time(c, d);
    if (reg == 0x2231) {
        if (host && !automatic) return;
        if ((v & 0x80) && automatic) *q = (Sa1Chars){0};
        q->config = v & 31;
    } else if (reg == 0x2236) {
        if (!automatic && (!manual || host)) return;
        begin(c, at, automatic);
    } else if (manual && !host && q->depth) {
        unsigned index = reg & 15;
        q->brf[index] = v;
        if ((index & 7) != 7 || q->next) return;
        memcpy(q->pixels, q->brf + (index & 8), 8);
        q->next = at + 2;
    }
    sa1_reschedule(c);
}

static void unpack(Cart *c, Sa1Chars *q, unsigned column) {
    unsigned depth = q->depth;
    unsigned line = (q->tile / q->columns) * 8 + q->row;
    unsigned offset = (line * q->columns + q->tile % q->columns) * depth + column;
    unsigned packed = c->ram[(q->source + offset) & (c->ramSize - 1)];
    unsigned count = 8 / depth;
    for (unsigned i = 0; i < count; ++i)
        q->pixels[count * column + i] = (packed >> (i * depth)) & ((1u << depth) - 1);
}

void sa1_char_tick(Cart *c, uint64_t at) {
    Sa1 *d = c->deviceState;
    Sa1Chars *q = &d->chars;
    unsigned reads = q->automatic ? 2 * q->depth : 0;
    q->next = at + 2;
    q->busyAt = at;
    if (q->phase < reads) {
        // Two slots per packed byte. Hold the BW-RAM bus for both.
        q->bus = SA1_BW;
        if (q->phase & 1) unpack(c, q, q->phase >> 1);
        ++q->phase;
        return;
    }

    // One slot per plane byte. SNES tiles interleave pairs of planes.
    q->bus = SA1_IRAM;
    unsigned plane = q->phase - reads, buffer = q->tile & 1;
    unsigned address = q->base + buffer * 8 * q->depth + (plane / 2) * 16 + q->row * 2 + (plane & 1);
    unsigned bits = 0;
    for (unsigned i = 0; i < 8; ++i) bits |= ((q->pixels[i] >> plane) & 1) << (7 - i);
    sa1_write_iram(d, address, bits);
    if (++q->phase != reads + q->depth) return;

    q->phase = 0;
    if (!q->automatic) q->next = 0; // the next row needs another BRF write
    if (++q->row != 8) return;
    q->row = 0;
    ++q->tile;
    if (!q->automatic) return;
    q->ready |= 1u << buffer;
    if (q->tile == 1) sa1_host_signal(c, 0x20);
    if (q->ready == 3) q->next = 0; // both buffers await the host
}

bool sa1_char_read(Cart *c, uint32_t address, uint8_t *value) {
    Sa1 *d = c->deviceState;
    Sa1Chars *q = &d->chars;
    if (!q->automatic || !q->ready || (address >> 20) != 4) return false;
    if ((address ^ (q->source + q->consumed)) & (c->ramSize - 1)) return false;
    unsigned size = q->depth * 8, buffer = (q->consumed / size) & 1;
    if (!(q->ready & (1u << buffer))) return false;
    *value = d->iram[q->base + q->consumed % (size * 2)];
    if (++q->consumed % size == 0) {
        q->ready &= ~(1u << buffer);
        if (!q->next) {
            q->next = c->snes->cycles + 2;
            sa1_reschedule(c);
        }
    }
    return true;
}

void sa1_char_state(Cart *c, StateHandler *sh) {
    Sa1 *d = c->deviceState;
    Sa1Chars *q = &d->chars;
    sh_handleLongLongs(sh, &q->next, NULL);
    sh_handleInts(sh, &q->source, &q->tile, &q->consumed, NULL);
    sh_handleWords(sh, &q->base, NULL);
    sh_handleBytes(sh, &q->config, &q->depth, &q->columns, &q->row, &q->phase, &q->ready, NULL);
    sh_handleBools(sh, &q->automatic, NULL);
    sh_handleByteArray(sh, q->brf, sizeof q->brf);
    sh_handleByteArray(sh, q->pixels, sizeof q->pixels);
    if (!sh->saving) {
        q->busyAt = 0;
        if (q->depth || q->automatic || q->next) {
            if ((q->depth != 2 && q->depth != 4 && q->depth != 8) ||
                    q->base + q->depth * 16 > 2048 || q->row >= 8 ||
                    q->phase >= (q->automatic ? 3 : 1) * q->depth ||
                    (q->automatic && (!q->columns || q->columns > 32)) ||
                    (q->next && q->next != c->snes->cycles + 2)) *q = (Sa1Chars){0};
        }
        c->snes->cartEvent = sa1_deadline(d);
    }
}
