// G48 normal transfers. One step occupies one two-master-clock slot.
// Register programming and live transfer cursors are kept separate.
#include "sa1.h"
#include <stddef.h>

bool sa1_dma_valid(unsigned control) {
    if ((control & 0xa0) != 0x80) return false;
    switch (control & 7) {
        case 0: case 4: return true; // ROM to either RAM
        case 1: case 6: return true; // RAM to the other RAM
        default: return false;
    }
}

static void set_byte(uint32_t *field, unsigned byte, unsigned v) {
    unsigned shift = byte * 8;
    *field = (*field & ~(255u << shift)) | (v << shift);
}

void sa1_dma_write(Cart *c, unsigned reg, uint8_t v, bool host) {
    Sa1 *d = c->deviceState;
    Sa1Dma *x = &d->dma;
    if (reg == 0x2230) {
        // Disable cancels an outstanding byte. Enabling initializes the
        // parameter registers before programming a fresh transfer.
        *x = (Sa1Dma){ .control = v & 0xf7 };
#ifdef SA1_CHARS
        d->chars = (Sa1Chars){0};
#endif
        sa1_reschedule(c);
#ifdef SA1_CHARS
    } else if (reg == 0x2231) {
        sa1_char_write(c, reg, v, host);
#endif
    } else if (reg >= 0x2232 && reg <= 0x2234) {
        set_byte(&x->source, reg - 0x2232, v);
    } else if (reg >= 0x2235 && reg <= 0x2237) {
        set_byte(&x->destination, reg - 0x2235, v);
#ifdef SA1_CHARS
        if (reg == 0x2236 && (x->control & 0x20)) {
            sa1_char_write(c, reg, v, host);
            return;
        }
#endif
        if (host || x->next || !sa1_dma_valid(x->control) || !x->count) return;
        if (reg != (x->control & 4 ? 0x2237 : 0x2236)) return;
        x->from = x->source;
        x->to = x->destination;
        x->remaining = x->count;
        x->next = sa1_access_time(c, d) + 2;
        sa1_reschedule(c);
    } else if (reg == 0x2238) x->count = (x->count & 0xff00) | v;
    else if (reg == 0x2239) x->count = (x->count & 255) | (v << 8);
}

void sa1_dma_tick(Cart *c, uint64_t at) {
    Sa1 *d = c->deviceState;
    Sa1Dma *x = &d->dma;
    unsigned src = x->control & 3;
    unsigned dstBus = x->control & 4 ? SA1_BW : SA1_IRAM;
    bool single = !src && dstBus == SA1_IRAM;
    x->next = at + 2;
    if (!x->half) {
        unsigned srcBus = !src ? SA1_ROM : src == 1 ? SA1_BW : SA1_IRAM;
        if (sa1_dma_busy(d, at, srcBus) || (single && sa1_dma_busy(d, at, dstBus))) return;
        if (!src) x->latch = sa1_rom_bus(c, x->from);
        else if (src == 1) x->latch = c->ram[x->from & (c->ramSize - 1)];
        else x->latch = d->iram[x->from & 0x7ff];
        if (!single) {
            x->half = true;
            return;
        }
    } else if (sa1_dma_busy(d, at, dstBus)) return;

    // DMA addresses are device offsets. Bitmap mode and the CPU's
    // selected RAM window do not alter them. Check protection per byte.
    if (dstBus == SA1_IRAM) {
        sa1_write_iram(d, x->to, x->latch);
    } else {
        unsigned index = x->to & (c->ramSize - 1);
        if (sa1_bw_writable(d, index)) c->ram[index] = x->latch;
    }
    x->half = false;
    x->from = (x->from + 1) & 0xffffff;
    x->to = (x->to + 1) & 0xffffff;
    if (!--x->remaining) {
        x->next = 0;
        sa1_signal(c, 0x20, at);
    }
}

void sa1_dma_state(Cart *c, Sa1 *d, StateHandler *sh) {
    Sa1Dma *x = &d->dma;
    sh_handleLongLongs(sh, &x->next, NULL);
    sh_handleInts(sh, &x->source, &x->destination, &x->from, &x->to, NULL);
    sh_handleWords(sh, &x->count, &x->remaining, NULL);
    sh_handleBytes(sh, &x->control, &x->latch, NULL);
    sh_handleBools(sh, &x->half, NULL);
    if (c && !sh->saving) {
        if (x->next && (x->next != c->snes->cycles + 2 || !sa1_dma_valid(x->control) || !x->remaining))
            *x = (Sa1Dma){0};
        c->snes->cartEvent = sa1_deadline(d);
    }
}
