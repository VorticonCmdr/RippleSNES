#include "cx4.h"

// Tags use full 24-bit bus addresses. The two physical slots can hold
// copies of the same program page and are independent of later ROM remaps.
static unsigned address(const Cx4 *d, unsigned page) {
    unsigned base = d->io[9] | d->io[10] << 8 | d->io[11] << 16;
    return (base + page * 512) & 0xffffff;
}

static void fill(Cart *c, unsigned slot, unsigned tag) {
    Cx4 *d = c->deviceState;
    d->io[8] = slot;
    d->tag[slot] = tag;
#ifdef CX4_TIMING
    d->valid &= ~(1u << slot);
    d->clock.slot = slot;
    d->clock.remaining = 512;
    d->clock.fillWait = cx4_wait(d, tag);
#else
    for (unsigned i = 0; i < 512; ++i)
        d->code[slot][i] = cx4_private_read(c, (tag + i) & 0xffffff);
    d->valid |= 1u << slot;
#endif
}

void cx4_preload(Cart *c) {
    Cx4 *d = c->deviceState;
    unsigned page = d->io[13] | d->io[14] << 8;
    fill(c, d->io[8] & 1, address(d, page));
}

static bool hit(Cx4 *d, unsigned slot, unsigned tag) {
    return (d->valid & (1u << slot)) && d->tag[slot] == tag;
}

bool cx4_ready(Cart *c) {
    Cx4 *d = c->deviceState;
    if (!d->cpu.running) return false;
#ifdef CX4_TIMING
    if (d->clock.remaining) return false;
#endif
    unsigned tag = address(d, d->cpu.pb);
    unsigned slot = d->io[8] & 1;
    if (d->rollover) {
        d->rollover = false;
        slot = 1;
        if (!hit(d, slot, tag)) fill(c, slot, tag);
    } else if (!hit(d, slot, tag)) {
        slot ^= 1;
        if (!hit(d, slot, tag)) {
            if (d->io[12] & (1u << slot)) slot ^= 1;
            if (d->io[12] & (1u << slot)) {
                d->cpu.running = false;
                return false;
            }
            fill(c, slot, tag);
        }
    }
    d->io[8] = slot;
    return hit(d, slot, tag);
}

unsigned cx4_step(Cart *c) {
    Cx4 *d = c->deviceState;
    if (!cx4_ready(c)) return 0;
    unsigned slot = d->io[8];
    uint8_t *word = d->code[slot] + 2 * d->cpu.pc;
    return cx4_execute(d, word[0] | word[1] << 8);
}
