// G51. Validate a detached copy before snes_loadState can change either
// CPU, the battery, or the currently displayed frame.
#include "sa1.h"
#include <string.h>

static uint64_t ticks(const uint8_t *p) {
    uint64_t v;
    memcpy(&v, p, sizeof v); // little-endian Wasm, unaligned wire format
    return v;
}

static bool valid_chars(const Sa1Chars *q, unsigned control) {
    if (q->config > 31 || q->ready > 3 || q->row >= 8) return false;
    if (!q->depth) return !(q->next || q->automatic || q->ready || q->columns || q->phase || q->row);
    if (q->depth != 2 && q->depth != 4 && q->depth != 8) return false;
    if (q->base >= 2048 || q->base % (q->depth * 16)) return false;
    if (q->automatic) {
        if ((control & 0x30) != 0x30 || !q->columns || q->columns > 32 ||
            (q->columns & (q->columns - 1)) || q->source >= 0x40000) return false;
        return q->phase < q->depth * 3 && !!q->next == (q->ready != 3) &&
               (q->next || (!q->row && !q->phase));
    }
    return (control & 0xb0) == 0xa0 && !q->columns && !q->ready &&
           q->phase < q->depth && (q->next || !q->phase);
}

static bool valid_peripherals(const Sa1 *d, uint64_t now, bool pal) {
    const Sa1Timing *t = &d->timing;
    const Sa1Irq *irq = &d->irq;
    const Sa1Math *m = &d->math;
    const Sa1Dma *dma = &d->dma;
    if (t->used >= sizeof t->data || (t->host & 127) > SA1_FAST ||
        (t->high && (t->high > 0xffffff || !(t->high & 1)))) return false;
    if ((irq->irqSamples | irq->nmiSamples) >> t->used) return false;
    if (t->next && ((d->ccnt & 0x60) || d->cpu.stopped)) return false;
    if ((d->ccnt & 0x20) && (t->used || t->half || dma->next || d->chars.next)) return false;
    if ((irq->origin & 1) || irq->origin > now || (irq->host & ~0xa0) ||
        (irq->flags & 15) || (irq->mode & ~0x83)) return false;
    if ((irq->h | irq->v | irq->latchedH | irq->latchedV) > 511) return false;
    if (irq->match != sa1_timer_match(now, irq->origin, irq->mode, irq->h, irq->v, pal)) return false;
    if ((m->result | m->pending) >> 40 || m->address > 0xffffff || m->cursor > 0x7ffffff ||
        m->mode > 3 || ((m->overflow | m->pendingOverflow) & 127) || (m->shift & 0x70)) return false;
    if ((dma->from | dma->to | dma->source | dma->destination) > 0xffffff || (dma->control & 8))
        return false;
    if (dma->next) {
        if (!sa1_dma_valid(dma->control) || !dma->remaining || (dma->half && !(dma->control & 7)))
            return false;
    } else if (dma->remaining || dma->half) return false;
    if (!valid_chars(&d->chars, dma->control)) return false;

    const struct { uint64_t at; unsigned limit; } events[] = {
        {t->next, 2}, {m->done, 12}, {m->ready, 4}, {dma->next, 2}, {d->chars.next, 2},
    };
    for (unsigned i = 0; i < sizeof events / sizeof *events; ++i) {
        uint64_t at = events[i].at;
        if (at && ((at & 1) || at <= now || at - now > events[i].limit)) return false;
    }
    return true;
}

bool sa1_valid_state(uint8_t *state, unsigned length, bool pal) {
    // Device version 7 follows the shared cartridge deadline and IRQ pin.
    enum { CYCLES = 29 + 10 + 3 + 12 * 2 + 2 * 4,
           DEVICE = 29 + 11 + 47 + 32 + 50 + 31 + 53 + 2067 };
    if (length < CYCLES + 8 + 9 + DEVICE) return false;
    uint64_t now = ticks(state + CYCLES);
    if ((now & 1) || now > UINT64_MAX - 0x200000) return false;
    uint8_t *record = state + length - DEVICE;
    Sa1 d = {0};
    StateHandler read = { .data = record, .allocSize = DEVICE };
    sa1_fields(NULL, &d, &read);
    if (read.offset != DEVICE || !valid_peripherals(&d, now, pal)) return false;
    if (record[-1] != !!(d.irq.host & d.sie) || ticks(record - 9) != sa1_deadline(&d)) return false;
    if ((d.cpu.waiting && d.cpu.stopped) || ((d.cbwe | d.bbf | d.sbwe) & 127) ||
        (d.scnt & ~0x5f) || (d.cie & 15) || (d.sie & ~0xa0) || d.bmaps > 31 ||
        d.bwpa > 15 || (!d.released && !(d.ccnt & 0x20))) return false;
    for (unsigned i = 0; i < 4; ++i) if (d.banks[i] & ~0x87) return false;

    // Reject noncanonical booleans and stale bytes beyond the replay cursor.
    uint8_t canonical[DEVICE];
    StateHandler write = { .saving = true, .bounded = true, .data = canonical, .allocSize = DEVICE };
    sa1_fields(NULL, &d, &write);
    return !write.failed && write.offset == DEVICE && !memcmp(canonical, record, DEVICE);
}
