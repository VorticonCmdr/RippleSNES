// G45 shared clock. All deadlines use SNES master clocks. The bus grant
// model is provisional. See docs/g45.md for assumptions and evidence.
#include "sa1.h"
#include <stddef.h>
#include <string.h>

static unsigned resource(uint32_t address, bool host) {
    uint8_t bank = address >> 16;
    uint16_t a = address;
    if (bank >= 0xc0) return SA1_ROM;
    if (bank & 0x40) return !host || bank <= 0x4f ? SA1_BW : SA1_FREE;
    if (a >= 0x8000) return SA1_ROM;
    if (a >= 0x6000) return SA1_BW;
    if ((a >= 0x3000 && a < 0x3800) || (!host && a < 0x800)) return SA1_IRAM;
    return SA1_FREE;
}

// Called after any pending DMA, before the host advances its clock. A
// FastROM read pauses the core. An eight-clock DMA byte is never FastROM.
void sa1_host(Snes *s, uint32_t address, unsigned cycles, unsigned kind) {
    Sa1 *d = s->cart->deviceState;
    Sa1Timing *t = &d->timing;
    unsigned bus = resource(address, true);
#ifdef SA1_DMA
    if (kind == SA1_HOST_DMA) bus |= 0x80;
#else
    if (!t->next) return;
#endif
    if (!bus) return;
    t->host = kind == SA1_HOST_READ && cycles == 6 && bus == SA1_ROM ? SA1_FAST : bus;
    t->refresh = 0;
    t->hostEnd = s->cycles + cycles;
    if (s->hPos < 536 && s->hPos + cycles >= 536) {
        // LakeSnes adds 40 clocks on the tick reaching H=536. The host
        // relinquishes the cartridge during those twenty extra slots.
        t->refresh = s->cycles + 536 - s->hPos;
        t->hostEnd += 40;
    }
}

static bool conflict(const Sa1Timing *t, uint64_t at, unsigned bus, bool dma) {
    if (!t->host || at > t->hostEnd) return false;
    uint64_t remaining = t->hostEnd - at;
    if (t->refresh) {
        if (at < t->refresh) remaining -= 40;
        else if (at < t->refresh + 40) return false;
    }
    if (t->host == SA1_FAST || (dma && (t->host & 0x80))) return true;
    return bus != SA1_FREE && bus == (t->host & 0x7f) && remaining < (bus == SA1_IRAM ? 2 : 4);
}

#ifdef SA1_DMA
bool sa1_dma_busy(const Sa1 *d, uint64_t at, unsigned bus) {
    return d->dma.cpuBus == bus || conflict(&d->timing, at, bus, true);
}
#endif

// Return the completion clock or zero if the caller's horizon intervened.
// An aligned ROM pair costs two slots. An isolated odd fetch, a discarded
// upper byte followed by another ROM word, and BW-RAM need a second slot.
static uint64_t grant(Sa1 *d, unsigned kind, uint32_t address) {
    Sa1Timing *t = &d->timing;
    unsigned bus = kind >= SA1_IDLE ? SA1_FREE : resource(address, false);
    bool paired = bus == SA1_ROM && kind == SA1_READ && t->high && t->high == address;
    while (t->next <= t->limit) {
        bool busy = conflict(t, t->next, paired ? SA1_FREE : bus, false);
        uint64_t at = t->next;
        t->next += 2;
#ifdef SA1_CHARS
        if (d->chars.busyAt == at && d->chars.bus == bus) busy = true;
#endif
        if (busy) continue;
#ifdef SA1_DMA
        if (d->dma.next == at) d->dma.cpuBus = paired ? SA1_FREE : bus;
#endif
        if (!t->half && (bus == SA1_BW || (bus == SA1_ROM && !paired &&
                (t->high || (address & 1))))) {
            t->half = true;
            continue;
        }
        t->half = false;
        t->high = kind == SA1_READ && bus == SA1_ROM && !(address & 1) ? address + 1 : 0;
        return at;
    }
    return 0;
}

// A LakeSnes instruction is a C call, with all external effects going
// through the three callbacks. Reconstruct the local registers from the
// instruction boundary and the completed read values. Never repeat an
// already-completed access. Discard the speculative tail at the horizon.
static uint8_t access_bus(Cart *c, unsigned kind, uint32_t address, uint8_t value) {
    Sa1 *d = c->deviceState;
    Sa1Timing *t = &d->timing;
    if (t->blocked) return 0;
    unsigned index = t->pos++;
    if (index < t->used) {
#ifdef SA1_IRQ
        sa1_sample(d, index, true);
#endif
        return t->data[index];
    }
    if (index >= sizeof t->data) __builtin_trap(); // one block-move iteration per call
    uint64_t at = grant(d, kind, address);
    if (!at) {
        t->blocked = true;
        return 0;
    }
#ifdef SA1_FAST_BUS
    // grant() has already resolved contention. Only bypass the callback
    // for side-effect-free reads, never for a vector or reset sequence.
    if (kind == SA1_READ && !d->resetting && !d->irq.active->readingVector &&
            (address >= 0xc00000 || (address & 0x408000) == 0x8000)) {
        ++d->accesses;
        value = d->bus = sa1_rom_read(c, address >> 16, address);
    } else if (kind == SA1_READ && ((address & 0x40f800) == 0 || (address & 0x40f800) == 0x3000)) {
        ++d->accesses;
        value = d->bus = d->iram[address & 0x7ff];
    } else
#endif
    if (kind == SA1_READ) value = d->cpu.read(c, address);
    else if (kind == SA1_WRITE) d->cpu.write(c, address, value);
    else d->cpu.idle(c, kind == SA1_WAIT);
#ifdef SA1_IRQ
    sa1_sample(d, index, false);
#endif
    t->data[t->used++] = value;
#ifdef SA1_TIMING_TRACE
    sa1_trace(c, at, kind, address, value);
#endif
    return value;
}

static uint8_t timed_read(void *mem, uint32_t a) {
    return access_bus(mem, SA1_READ, a & 0xffffff, 0);
}

static void timed_write(void *mem, uint32_t a, uint8_t v) {
    access_bus(mem, SA1_WRITE, a & 0xffffff, v);
}

static void timed_idle(void *mem, bool wait) {
    access_bus(mem, wait ? SA1_WAIT : SA1_IDLE, 0, 0);
}

static bool running(const Sa1 *d) {
    return !(d->ccnt & 0x60) && !d->cpu.stopped &&
        (!d->cpu.waiting || d->cpu.irqWanted || d->cpu.nmiWanted);
}

void sa1_control(Cart *c, uint8_t previous) {
    Sa1 *d = c->deviceState;
    Sa1Timing *t = &d->timing;
    if (d->ccnt & 0x20) {
        *t = (Sa1Timing){0};
#ifdef SA1_DMA
        d->dma = (Sa1Dma){0};
#endif
#ifdef SA1_CHARS
        d->chars = (Sa1Chars){0};
#endif
    } else if (!running(d)) t->next = 0;
    else if (previous & 0x60) t->next = c->snes->cycles + 2;
    cart_schedule(c, t->next ? t->next : UINT64_MAX);
}

static void run_until(Cart *c, uint64_t now) {
    Sa1 *d = c->deviceState;
    Sa1Timing *t = &d->timing;
    t->limit = now;
    while (t->next && t->next <= t->limit) {
        Cpu work = d->cpu;
        work.read = timed_read;
        work.write = timed_write;
        work.idle = timed_idle;
        t->pos = 0;
        t->blocked = false;
        d->resetting = work.resetWanted;
        d->accesses = 0;
#ifdef SA1_IRQ
        d->irq.active = &work;
#endif
        cpu_runOpcode(&work);
#ifdef SA1_IRQ
        d->irq.active = NULL;
#endif
        d->resetting = false;
        if (t->blocked) break;
        work.read = d->cpu.read;
        work.write = d->cpu.write;
        work.idle = d->cpu.idle;
        d->cpu = work;
        t->used = 0;
#ifdef SA1_IRQ
        d->irq.irqSamples = d->irq.nmiSamples = 0;
#endif
        if (!running(d)) t->next = 0;
    }
}

#ifdef SA1_IRQ
uint64_t sa1_access_time(const Cart *c, const Sa1 *d) {
    // grant() has already advanced the cursor to the next slot.
    return d->irq.active ? d->timing.next - 2 : c->snes->cycles;
}

static uint64_t peripheral(const Sa1 *d) {
    uint64_t next = d->irq.match ? d->irq.match : UINT64_MAX;
#ifdef SA1_MATH
    if (d->math.done && d->math.done < next) next = d->math.done;
    if (d->math.ready && d->math.ready < next) next = d->math.ready;
#endif
#ifdef SA1_DMA
    if (d->dma.next && d->dma.next < next) next = d->dma.next;
#endif
#ifdef SA1_CHARS
    if (d->chars.next && d->chars.next < next) next = d->chars.next;
#endif
    return next;
}

uint64_t sa1_deadline(const Sa1 *d) {
    uint64_t next = peripheral(d);
    return d->timing.next && d->timing.next < next ? d->timing.next : next;
}

void sa1_reschedule(Cart *c) {
    Sa1 *d = c->deviceState;
    if (!d->irq.active) cart_schedule(c, sa1_deadline(d));
    else {
        uint64_t next = peripheral(d);
        if (next <= d->timing.limit) d->timing.limit = next - 1;
    }
}
#endif

void sa1_sync(Cart *c, uint64_t now) {
    Sa1 *d = c->deviceState;
    Sa1Timing *t = &d->timing;
#ifdef SA1_IRQ
    // Peripheral completions precede a CPU access at the same clock.
    // Register writes inside run_until can shorten the current span.
    for (;;) {
        uint64_t event = peripheral(d);
        if (event <= now && (!t->next || event <= t->next)) {
            if (event == d->irq.match) sa1_fire(c);
#ifdef SA1_MATH
#ifdef SA1_FAST_BUS
            if (event == d->math.done || event == d->math.ready) sa1_math_finish(c, event);
#else
            sa1_math_finish(c, event);
#endif
#endif
#ifdef SA1_DMA
#ifdef SA1_CHARS
            if (event == d->chars.next) sa1_char_tick(c, event);
#endif
            if (event == d->dma.next) {
                // In CPU-priority RAM transfers the CPU claims its slot
                // first. A control write can cancel the transfer here.
                d->dma.cpuBus = SA1_FREE;
                if (event == t->next) {
                    if ((d->dma.control & 0x40) || !(d->dma.control & 3)) t->next += 2;
                    else run_until(c, event);
                }
                if (event == d->dma.next) sa1_dma_tick(c, event);
            }
#endif
        } else if (t->next && t->next <= now) {
            run_until(c, event <= now ? event - 1 : now);
        } else {
#ifdef SA1_FAST_BUS
            // The final comparison already computed both next deadlines.
            c->snes->cartEvent = t->next && t->next < event ? t->next : event;
#endif
            break;
        }
    }
#ifndef SA1_FAST_BUS
    c->snes->cartEvent = sa1_deadline(d);
#endif
#else
    run_until(c, now);
    c->snes->cartEvent = t->next ? t->next : UINT64_MAX;
#endif
    if (now >= t->hostEnd) {
        t->host = SA1_FREE;
        t->hostEnd = t->refresh = 0;
    }
}

void sa1_timing_state(Cart *c, Sa1 *d, StateHandler *sh) {
    Sa1Timing *t = &d->timing;
    sh_handleLongLongs(sh, &t->next, &t->hostEnd, &t->refresh, NULL);
    sh_handleInts(sh, &t->high, NULL);
    sh_handleBytes(sh, &t->host, &t->used, NULL);
    sh_handleBools(sh, &t->half, NULL);
    if (sh->saving) memset(t->data + t->used, 0, sizeof t->data - t->used);
    sh_handleByteArray(sh, t->data, sizeof t->data);
    if (c && !sh->saving) {
        if (t->used >= sizeof t->data || t->next > c->snes->cycles + 2 ||
                (t->next && t->next <= c->snes->cycles)) *t = (Sa1Timing){0};
        c->snes->cartEvent = t->next ? t->next : UINT64_MAX;
    }
}
