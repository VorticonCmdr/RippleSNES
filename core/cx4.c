// G53 host-side probe. Mapping choices and hardware references in docs/g53.md.
#include "cx4.h"
#include <stddef.h>
#ifdef CX4_TRACE
void x2_port(Cart *, unsigned, unsigned, bool);
#endif

#ifdef CX4_DMA
#define CX4_VERSION 0x500
#elif defined(CX4_TIMING)
#define CX4_VERSION 0x400
#elif defined(CX4_CACHE)
#define CX4_VERSION 0x300
#elif defined(CX4_CPU)
#define CX4_VERSION 0x200
#else
#define CX4_VERSION 0x100
#endif

#ifdef CX4_FAST
// Install pages only while no scheduled chip work can claim the bus.
// Keep a bounded list so short programs only revoke pages actually used.
void cx4_unmap(Cart *c) {
    Cx4 *d = c->deviceState;
    while (d->count) c->pages[d->mapped[--d->count]].read = NULL;
}
#endif

static void reset(Cart *c) {
#ifdef CX4_FAST
    cx4_unmap(c);
#endif
    *(Cx4 *)c->deviceState = (Cx4){ .io = { [0x10] = 0x33, [0x12] = 1 } };
}

static void sync_board(Cart *c, uint64_t now) {
#ifdef CX4_TIMING
    cx4_sync(c, now);
#else
    // No instruction, DMA or cache clock in the board probe.
    (void)c;
    (void)now;
#endif
}

void cx4_fields(Cx4 *d, StateHandler *sh) {
#ifdef CX4_DMA
    cx4_control_state(&d->control, sh);
#endif
#ifdef CX4_TIMING
    cx4_clock_state(&d->clock, sh);
#endif
#ifdef CX4_CACHE
    sh_handleByteArray(sh, d->code[0], 512);
    sh_handleByteArray(sh, d->code[1], 512);
    sh_handleInts(sh, &d->tag[0], &d->tag[1], NULL);
    sh_handleBytes(sh, &d->valid, NULL);
    sh_handleBools(sh, &d->rollover, NULL);
#endif
#ifdef CX4_CPU
    cx4_cpu_state(&d->cpu, sh);
#endif
    sh_handleByteArray(sh, d->ram, sizeof d->ram);
    sh_handleByteArray(sh, d->io, sizeof d->io);
    sh_handleByteArray(sh, d->vectors, sizeof d->vectors);
    sh_handleByteArray(sh, d->gpr, sizeof d->gpr);
}

static void state(Cart *c, StateHandler *sh) {
    Cx4 *d = c->deviceState;
#ifdef CX4_FAST
    if (!sh->saving) cx4_unmap(c);
#endif
    cx4_fields(d, sh);
#ifdef CX4_TIMING
    if (!sh->saving && (d->clock.slot > 1 || d->clock.remaining > 512))
        d->clock = (Cx4Clock){0};
    if (!sh->saving) d->clock.last = cx4_active(d) ? c->snes->cycles : 0;
#endif
}

static uint8_t read_map(Cart *c, uint8_t bank, uint16_t a, uint8_t open, bool host) {
    (void)host;
    const Cx4 *d = c->deviceState;
    if (bank >= 0x70 && bank <= 0x77 && a < 0x8000) return 0; // no SRAM
    if ((bank & 0x40) || a < 0x6000) return open;
    if (a >= 0x8000) {
        unsigned offset = ((bank & 63u) << 15) | (a & 0x7fff);
        // In single-chip mode only CE1 is asserted. The split board's
        // first ROM ignores A20. LakeSnes already mirrors its 512 KiB tail.
        if (d->io[0x12]) {
            if (c->device->model == CX4_SPLIT) offset &= 0xfffff;
        } else if (c->device->model == CX4_SINGLE && offset >= 0x100000) {
            return open; // no second chip installed
        }
#ifdef CX4_FAST
        if (host && !cx4_active(d)) {
            unsigned i = (bank << 3) | (a >> 13);
            Cx4 *board = c->deviceState;
            if (!c->pages[i].read && board->count < sizeof board->mapped / sizeof *board->mapped) {
                board->mapped[board->count++] = i;
                c->pages[i].read = c->rom + (offset & ~0x1fffu);
            }
        }
#endif
        return c->rom[offset];
    }
    a &= 0xfff;
    if (a < 0xc00) return d->ram[a];
    if (a >= 0xf40 && a <= 0xf52) return d->io[a - 0xf40];
#ifdef CX4_TIMING
    if (a >= 0xf53 && a <= 0xf5f && a != 0xf58 && a != 0xf5a) return cx4_status(d);
#endif
    if (a >= 0xf60 && a < 0xf80) return d->vectors[a - 0xf60];
    if (a >= 0xf80 && (a & 63) < sizeof d->gpr) return d->gpr[a & 63];
    return 0; // idle status and unused ports
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
#ifdef CX4_TRACE
    if (!(bank & 0x40) && (a | 0x1000) == 0x7f5e) x2_port(c, 0x7f5e, 0, false);
#endif
#ifdef CX4_TIMING
    const Cx4 *d = c->deviceState;
    if (!(bank & 0x40) && a >= 0x8000 && (cx4_status(d) & 0x80)) {
        if (!bank && a >= 0xffe0) return d->vectors[a & 31];
        return c->snes->openBus;
    }
#endif
    return read_map(c, bank, a, c->snes->openBus, true);
}

#ifdef CX4_CACHE
uint8_t cx4_private_read(Cart *c, uint32_t address) {
    return read_map(c, address >> 16, address, 0, false);
}
#endif

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t value) {
    if ((bank & 0x40) || a < 0x6000 || a >= 0x8000) return;
    Cx4 *d = c->deviceState;
    a &= 0xfff;
#ifdef CX4_TRACE
    if (a >= 0xf40) x2_port(c, a | 0x7000, value, true);
#endif
    if (a < 0xc00) {
        d->ram[a] = value;
    } else if (a >= 0xf40 && a <= 0xf52) {
        switch (a) {
            case 0xf48: case 0xf51: case 0xf52: value &= 1; break;
            case 0xf4c: value &= 3; break;
            case 0xf4e: value &= 0x7f; break;
            case 0xf50: value &= 0x77; break;
        }
#ifdef CX4_FAST
        if (a == 0xf52 && d->io[18] != value) cx4_unmap(c);
#endif
        d->io[a - 0xf40] = value;
#ifdef CX4_DMA
        if (a == 0xf47 || a == 0xf51) cx4_control(c, a);
        if (d->control.locked || d->control.left) return;
#endif
#ifdef CX4_CACHE
        if (a == 0xf48 && !d->cpu.running) {
            cx4_preload(c);
#ifdef CX4_TIMING
            cx4_wake(c);
#endif
        }
#endif
#ifdef CX4_CPU
        if (a == 0xf4f && !d->cpu.running) {
            d->cpu.pb = d->io[13] | ((d->io[14] & 127) << 8);
            d->cpu.pc = value;
            d->cpu.running = true;
#ifdef CX4_TIMING
            d->rollover = false;
            d->clock.delay = 0;
            cx4_ready(c);
#ifdef CX4_DMA
            if (!d->cpu.running) cx4_stopped(c);
#endif
            cx4_wake(c);
#endif
        }
#endif
#ifdef CX4_DMA
    } else if (a >= 0xf53 && a <= 0xf5e) {
        cx4_control(c, a);
#endif
    } else if (a >= 0xf60 && a < 0xf80) {
        d->vectors[a - 0xf60] = value;
    } else if (a >= 0xf80 && (a & 63) < sizeof d->gpr) {
        d->gpr[a & 63] = value;
    }
}

const CartDevice *cx4_board(const uint8_t *h, unsigned offset, unsigned length) {
    if (offset != 0x7fc0 || h[0x15] != 0x20 || h[0x16] != 0xf3 || h[0x17] != 11 ||
        h[0x18] || h[0x1a] != 0x33 || h[-3] || h[-1] != 0x10 || h[0x3d] < 0x80)
        return NULL;
    if ((h[0x1c] ^ h[0x1e]) != 0xff || (h[0x1d] ^ h[0x1f]) != 0xff) return NULL;
    // Both layouts expand to 2 MiB with the same board signature. Encode
    // the wiring in the state version so they cannot restore each other.
#define BOARD(kind) { .mapper = 8, .model = kind, .version = CX4_VERSION | kind, .bytes = sizeof(Cx4), \
    .reset = reset, .sync = sync_board, .read = read_board, .write = write_board, .state = state }
    static const CartDevice single = BOARD(CX4_SINGLE), split = BOARD(CX4_SPLIT);
#undef BOARD
    if (length == 0x180000) return &split;
    if (length == 0x200000) return &single;
    return NULL;
}
