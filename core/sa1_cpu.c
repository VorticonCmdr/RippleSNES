// The SA-1 runs the same instruction decoder as the host. Its memory
// callbacks never enter snes_cpuRead/Write, cart_sync or the SNES clock.
#include "sa1.h"
#include <stddef.h>

typedef struct {
    unsigned index;
    uint8_t shift, mask;
} BwField;

// Resolve a logical address to a physical byte and a field within it.
// BMAP bit 7 selects 8 KiB pages of pixels instead of raw BW-RAM bytes.
static bool bw_field(const Cart *c, uint8_t bank, uint16_t a, BwField *out) {
    const Sa1 *d = c->deviceState;
    unsigned offset;
    bool bitmap;
    if (!(bank & 0x40) && a >= 0x6000 && a < 0x8000) {
        bitmap = d->bmap & 0x80;
        offset = ((d->bmap & (bitmap ? 127u : 31u)) << 13) | (a & 0x1fff);
    } else if (bank >= 0x40 && bank < 0x80) {
        bitmap = bank >= 0x60;
        offset = ((bank & 31u) << 16) | a;
    } else {
        return false;
    }
    unsigned bits = bitmap ? ((d->bbf & 0x80) ? 2 : 4) : 8;
    unsigned bit = offset * bits;
    out->index = (bit >> 3) & (c->ramSize - 1);
    out->shift = bit & 7;
    out->mask = (1u << bits) - 1;
    return true;
}

static bool iram(uint16_t a) {
    return a < 0x800 || (a >= 0x3000 && a < 0x3800);
}

static uint8_t read_byte(Cart *c, uint8_t bank, uint16_t a) {
    Sa1 *d = c->deviceState;
    if (!(bank & 0x40)) {
        if (iram(a)) return d->iram[a & 0x7ff];
#ifdef SA1_MATH
        if (a >= 0x2306 && a <= 0x230d) return sa1_math_read(c, a);
#endif
#ifdef SA1_IRQ
        if (a == 0x2301) return (d->ccnt & 15) | d->irq.flags;
        if (a >= 0x2302 && a <= 0x2305) return sa1_counter(c, a);
        if (!bank && d->irq.active && d->irq.active->readingVector)
            return d->vectors[(a & 4 ? 4 : 2) + (a & 1)];
#else
        if (a == 0x2301) return d->ccnt & 15;
#endif
        if (d->resetting && !bank && (a == 0xfffc || a == 0xfffd))
            return d->entry >> ((a & 1) * 8);
        if (a >= 0x8000) return sa1_rom_read(c, bank, a);
    }
    if (bank >= 0xc0) return sa1_rom_read(c, bank, a);
    BwField f;
    if (bw_field(c, bank, a, &f)) return (c->ram[f.index] >> f.shift) & f.mask;
    return d->bus;
}

static void write_byte(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
#ifdef SA1_BUS_TRACE
    sa1_bus_trace(c, false, (bank << 16) | a, v);
#endif
    Sa1 *d = c->deviceState;
    if (!(bank & 0x40)) {
        if (iram(a)) {
            sa1_write_iram(d, a, v);
            return;
        }
#ifdef SA1_DMA
#ifdef SA1_CHARS
        if (a >= 0x2240 && a <= 0x224f) {
            sa1_char_write(c, a, v, false);
            return;
        }
#endif
        if (a >= 0x2230 && a <= 0x2239) {
            sa1_dma_write(c, a, v, false);
            return;
        }
#endif
        // Only SA-1-owned controls are writable from this side.
#ifdef SA1_MATH
        if ((a >= 0x2250 && a <= 0x2254) || (a >= 0x2258 && a <= 0x225b)) {
            sa1_math_write(c, a, v);
            return;
        }
#endif
#ifdef SA1_IRQ
        if ((a >= 0x2209 && a <= 0x220b) || (a >= 0x2210 && a <= 0x2215)) {
            sa1_irq_write(c, a, v);
            return;
        }
#endif
        switch (a) {
#ifndef SA1_IRQ
            case 0x2209: d->scnt = v & 0x5f; return;
            case 0x220a: d->cie = v & 0xf0; return;
#endif
            case 0x220c: case 0x220d: case 0x220e: case 0x220f:
                d->hostVectors[a - 0x220c] = v;
                return;
            case 0x2225: d->bmap = v; return;
            case 0x2227: d->cbwe = v & 0x80; return;
            case 0x222a: d->ciwp = v; return;
            case 0x223f: d->bbf = v & 0x80; return;
        }
    }
    BwField f;
    if (!bw_field(c, bank, a, &f)) return;
    if (!sa1_bw_writable(d, f.index)) return;
    uint8_t *byte = c->ram + f.index;
    *byte = (*byte & ~(f.mask << f.shift)) | ((v & f.mask) << f.shift);
}

static uint8_t read_cpu(void *mem, uint32_t address) {
    Cart *c = mem;
    Sa1 *d = c->deviceState;
    ++d->accesses;
    d->bus = read_byte(c, address >> 16, address);
    return d->bus;
}

static void write_cpu(void *mem, uint32_t address, uint8_t value) {
    Cart *c = mem;
    Sa1 *d = c->deviceState;
    ++d->accesses;
    d->bus = value;
    write_byte(c, address >> 16, address, value);
}

static void idle_cpu(void *mem, bool waiting) {
    Cart *c = mem;
    Sa1 *d = c->deviceState;
    (void)waiting;
    ++d->accesses;
}

void sa1_cpu_init(Cart *c) {
    Sa1 *d = c->deviceState;
    d->cpu = (Cpu){ .mem = c, .read = read_cpu, .write = write_cpu, .idle = idle_cpu };
    cpu_reset(&d->cpu, true);
}

void sa1_cpu_state(Sa1 *d, StateHandler *sh) {
    // LakeSnes serializes architectural state, never mem or callback pointers.
    cpu_handleState(&d->cpu, sh);
    sh_handleBytes(sh, &d->bus, &d->bmap, &d->cbwe, &d->ciwp, &d->bbf, &d->scnt, &d->cie, NULL);
    sh_handleByteArray(sh, d->hostVectors, sizeof d->hostVectors);
}

unsigned sa1_step(Cart *c) {
    Sa1 *d = c->deviceState;
    if (d->ccnt & 0x60) return 0; // external reset or wait
    d->accesses = 0;
    d->resetting = d->cpu.resetWanted;
    cpu_runOpcode(&d->cpu);
    d->resetting = false;
    return d->accesses;
}
