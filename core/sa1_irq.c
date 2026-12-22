// G46. The two flag registers retain requests independently of the
// enables. IRQ is level-sensitive. NMI forwards one edge per assertion.
#include "sa1.h"
#include <stddef.h>

uint64_t sa1_deadline(const Sa1 *d) {
    uint64_t next = d->timing.next ? d->timing.next : UINT64_MAX;
    return d->irq.match && d->irq.match < next ? d->irq.match : next;
}

void sa1_host_signal(Cart *c, uint8_t bits) {
    Sa1 *d = c->deviceState;
    d->irq.host |= bits & 0xa0;
    cart_irq(c, (d->irq.host & d->sie) != 0);
}

static void pins(Sa1 *d, Cpu *cpu) {
    cpu_setIrq(cpu, (d->irq.flags & d->cie & 0xe0) != 0);
    if (d->irq.nmiEdge) {
        cpu_nmi(cpu);
        d->irq.nmiEdge = false;
    }
}

void sa1_signal(Cart *c, unsigned bits, uint64_t at) {
    Sa1 *d = c->deviceState;
    Sa1Irq *q = &d->irq;
    if (bits & d->cie & ~q->flags & 0x10) q->nmiEdge = true;
    q->flags |= bits & 0xf0;
    // Keep the boundary state frozen for a partial instruction. The bus
    // callbacks sample new requests at their actual completion time.
    if (q->active || d->timing.used || d->timing.half || (d->ccnt & 0x60)) return;
    pins(d, &d->cpu);
    if (d->cpu.waiting && !d->cpu.stopped && !d->timing.next &&
            (d->cpu.irqWanted || d->cpu.nmiWanted)) d->timing.next = at + 2;
}

void sa1_sample(Sa1 *d, unsigned index, bool replay) {
    Sa1Irq *q = &d->irq;
    Cpu *cpu = q->active;
    unsigned bit = 1u << index;
    if (replay) {
        cpu->irqWanted = (q->irqSamples & bit) != 0;
        cpu->nmiWanted = (q->nmiSamples & bit) != 0;
    } else {
        pins(d, cpu);
        if (cpu->irqWanted) q->irqSamples |= bit;
        if (cpu->nmiWanted) q->nmiSamples |= bit;
    }
}

void sa1_irq_host_write(Cart *c, unsigned a, uint8_t v) {
    Sa1 *d = c->deviceState;
    if (a == 0x2200) {
        if (v & 0x20) {
            d->irq.flags = 0;
            d->irq.nmiEdge = false;
            d->irq.irqSamples = d->irq.nmiSamples = 0;
        } else sa1_signal(c, v & 0x90, c->snes->cycles);
        cart_schedule(c, sa1_deadline(d));
    } else {
        if (a == 0x2201) d->sie = v & 0xa0;
        else d->irq.host &= ~v;
        sa1_host_signal(c, 0);
    }
}

static unsigned width(const Sa1 *d) { return d->irq.mode & 0x80 ? 512 : 341; }
static unsigned height(const Cart *c, const Sa1 *d) {
    return d->irq.mode & 0x80 ? 512 : c->snes->palTiming ? 312 : 262;
}

// The free-running counter advances every four master clocks. Compute
// the next rising comparison directly, including when WAI disarms the CPU.
static void schedule(Cart *c, uint64_t now) {
    Sa1 *d = c->deviceState;
    Sa1Irq *q = &d->irq;
    unsigned w = width(d), h = height(c, d);
    bool horizontal = q->mode & 1, vertical = q->mode & 2;
    q->match = 0;
    if (!(horizontal || vertical) || (horizontal && q->h >= w) || (vertical && q->v >= h)) return;
    unsigned period = 4 * w * (vertical ? h : 1);
    unsigned offset = 4 * ((vertical ? w * q->v : 0) + (horizontal ? q->h : 0));
    uint64_t base = now - (now - q->origin) % period;
    q->match = base + offset;
    if (q->match <= now) q->match += period;
}

void sa1_fire(Cart *c) {
    Sa1 *d = c->deviceState;
    uint64_t at = d->irq.match;
    schedule(c, at);
    sa1_signal(c, 0x40, at);
}

static uint64_t access_time(const Cart *c, const Sa1 *d) {
    // grant() has already advanced the cursor to the next slot.
    return d->irq.active ? d->timing.next - 2 : c->snes->cycles;
}

uint8_t sa1_counter(Cart *c, unsigned a) {
    Sa1 *d = c->deviceState;
    Sa1Irq *q = &d->irq;
    if (a == 0x2302) {
        uint64_t dots = (access_time(c, d) - q->origin) / 4;
        q->latchedH = dots % width(d);
        q->latchedV = dots / width(d) % height(c, d);
    }
    return (a < 0x2304 ? q->latchedH : q->latchedV) >> (8 * (a & 1));
}

void sa1_irq_write(Cart *c, unsigned a, uint8_t v) {
    Sa1 *d = c->deviceState;
    Sa1Irq *q = &d->irq;
    uint64_t at = access_time(c, d);
    switch (a) {
        case 0x2209:
            d->scnt = v & 0x5f;
            sa1_host_signal(c, v & 0x80);
            return;
        case 0x220a:
            if (v & ~d->cie & q->flags & 0x10) q->nmiEdge = true;
            d->cie = v & 0xf0;
            break;
        case 0x220b: q->flags &= ~v; break;
        case 0x2210: q->mode = v & 0x83; break;
        case 0x2211: q->origin = at; break;
        case 0x2212: q->h = (q->h & 256) | v; break;
        case 0x2213: q->h = (q->h & 255) | ((v & 1) << 8); break;
        case 0x2214: q->v = (q->v & 256) | v; break;
        case 0x2215: q->v = (q->v & 255) | ((v & 1) << 8); break;
    }
    if (a < 0x2210) sa1_signal(c, 0, at);
    else schedule(c, at);
    if (!q->active) cart_schedule(c, sa1_deadline(d));
    else if (q->match && q->match <= d->timing.limit) d->timing.limit = q->match - 1;
}

void sa1_irq_state(Cart *c, StateHandler *sh) {
    Sa1 *d = c->deviceState;
    Sa1Irq *q = &d->irq;
    sh_handleLongLongs(sh, &q->origin, &q->match, NULL);
    sh_handleWords(sh, &q->h, &q->v, &q->latchedH, &q->latchedV, &q->irqSamples, &q->nmiSamples, NULL);
    sh_handleBytes(sh, &q->host, &q->flags, &q->mode, NULL);
    sh_handleBools(sh, &q->nmiEdge, NULL);
    if (!sh->saving) {
        if ((q->origin & 1) || q->origin > c->snes->cycles) q->origin = 0;
        schedule(c, c->snes->cycles);
        c->snes->cartEvent = sa1_deadline(d);
    }
}
