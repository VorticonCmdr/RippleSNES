// G56. A free-running 20 MHz oscillator, aligned at console reset.
#include "cx4.h"
#include <stddef.h>

void cx4_clock_state(Cx4Clock *t, StateHandler *sh) {
    sh_handleLongLongs(sh, &t->last, NULL);
    sh_handleInts(sh, &t->busAddress, NULL);
    sh_handleWords(sh, &t->remaining, NULL);
    sh_handleBytes(sh, &t->slot, &t->fillWait, &t->busWait, &t->delay, NULL);
    sh_handleBools(sh, &t->write, &t->wait, NULL);
}

static uint64_t ticks(uint64_t master, bool pal) {
    // Split first to avoid overflowing the product during extended runs.
    uint64_t n = pal ? 2000000 : 176, m = pal ? 2128137 : 189;
    return master / m * n + (master % m) * n / m;
}

unsigned cx4_wait(const Cx4 *d, unsigned address) {
    if ((address & 0x408000) == 0x008000) return 1 + (d->io[16] >> 4 & 7);
    if ((address & 0xf88000) == 0x700000) return 1 + (d->io[16] & 7);
    return 1;
}

uint8_t cx4_status(const Cx4 *d) {
    bool bus = d->clock.remaining || d->clock.busWait;
    return bus ? 0xc0 : d->cpu.running ? 0x40 : 0;
}

void cx4_bus(Cx4 *d, bool ram, bool write) {
    Cx4Clock *t = &d->clock;
    t->busAddress = d->cpu.mar;
    t->busWait = 1 + (d->io[16] >> (ram ? 0 : 4) & 7);
    t->write = write;
}

static void transfer(Cart *c, Cx4 *d) {
    Cx4Clock *t = &d->clock;
    unsigned a = t->busAddress;
    if (!t->write) d->cpu.mdr = cx4_private_read(c, a);
    else if ((a & 0x40e000) == 0x006000 && (a & 0xfff) < 3072)
        d->ram[a & 0xfff] = d->cpu.mdr;
    t->write = t->wait = false;
}

static void tick(Cart *c, Cx4 *d) {
    Cx4Clock *t = &d->clock;
    // A completing bus read is visible to an instruction retiring now.
    if (t->busWait && !--t->busWait) transfer(c, d);
    if (t->remaining) {
        if (--t->fillWait) return;
        unsigned i = 512 - t->remaining;
        unsigned a = (d->tag[t->slot] + i) & 0xffffff;
        d->code[t->slot][i] = cx4_private_read(c, a);
        if (!--t->remaining) d->valid |= 1u << t->slot;
        else t->fillWait = cx4_wait(d, (a + 1) & 0xffffff);
        return;
    }
    if (t->delay) {
        if (!--t->delay) cx4_ready(c);
        return;
    }
    if (d->cpu.running && !t->wait) {
        unsigned cost = cx4_step(c);
        if (cost) t->delay = cost - 1;
    }
}

void cx4_wake(Cart *c) {
    Cx4 *d = c->deviceState;
    if (!cx4_status(d)) return;
    d->clock.last = c->snes->cycles;
    cart_schedule(c, d->clock.last + 1);
}

void cx4_sync(Cart *c, uint64_t now) {
    Cx4 *d = c->deviceState;
    if (!cx4_status(d) || now <= d->clock.last) return;
    Cx4Clock *t = &d->clock;
    uint64_t n = ticks(now, c->snes->palTiming) - ticks(t->last, c->snes->palTiming);
    while (n-- && cx4_status(d)) tick(c, d);
    if (cx4_status(d)) {
        t->last = now;
        c->snes->cartEvent = now + 1;
    } else {
        t->last = 0;
        c->snes->cartEvent = UINT64_MAX;
    }
}
