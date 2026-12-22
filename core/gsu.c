// Super FX cartridge wiring. See docs/g27.md and docs/g33.md.
#include "gsu.h"
#include <stddef.h>

static bool owns(const Gsu *g, unsigned grant) {
    return (g->sfr & GSU_GO) && (g->scmr & grant);
}

bool gsu_read(Cart *c, uint32_t address, uint8_t *value) {
    const Gsu *g = c->deviceState;
    unsigned bank = (address >> 16) & 0x7f;
    if (bank < 0x60) {
        if (!owns(g, GSU_RON)) return false;
        unsigned offset = bank < 0x40 ? bank * 0x8000 + (address & 0x7fff) : address;
        *value = c->rom[offset & (c->romSize - 1)];
    } else if (bank == 0x70 || bank == 0x71) {
        if (!owns(g, GSU_RAN)) return false;
        *value = c->ram[address & (c->ramSize - 1)];
    } else {
        *value = 0;
    }
    return true;
}

bool gsu_write(Cart *c, uint32_t address, uint8_t value) {
    unsigned bank = (address >> 16) & 0x7f;
    if (bank == 0x70 || bank == 0x71) {
        if (!owns(c->deviceState, GSU_RAN)) return false;
        c->ram[address & (c->ramSize - 1)] = value;
    }
    return true;
}

static void reset(Cart *c) {
    Gsu *g = c->deviceState;
    *g = (Gsu){0};
#ifdef GSU_VARIANTS
    g->model = c->device->model;
#endif
#ifdef GSU_CPU
    g->pipeline = 1; // NOP before the first opcode fetch
#endif
}

#ifndef GSU_TIMING
// G26 consumes the scheduled event before calling sync. A pending R14
// read whose deadline passed without a grant waits for ownership.
static void gsu_sync(Cart *c, uint64_t now) {
    Gsu *g = c->deviceState;
    if ((g->sfr & GSU_R) && c->snes->cartEvent == UINT64_MAX &&
        gsu_read(c, ((uint32_t)g->rombr << 16) | g->r[14], &g->romData))
        g->sfr &= ~GSU_R;
#ifdef GSU_CPU
    // Provisional cadence until G29. A blocked instruction stays parked
    // until the host changes the grant. Never spin inside the CPU callback.
    if (c->snes->cartEvent != UINT64_MAX || !(g->sfr & GSU_GO)) return;
    if (gsu_step(c) && (g->sfr & GSU_GO))
        cart_schedule(c, now + 6);
#else
    (void)now;
#endif
}
#endif

static unsigned cache_index(const Gsu *g, uint16_t address) {
    return (address - 0x3100 + g->cbr) & 511;
}

static uint8_t read_port(Cart *c, Gsu *g, uint16_t a) {
    // During execution the CPU can still poll status and chip version.
    if ((g->sfr & GSU_GO) && a != 0x3030 && a != 0x3031 && a != 0x303b)
        return c->snes->openBus;
    if (a >= 0x3100) return g->cache[cache_index(g, a)];
    if (a < 0x3020) return g->r[(a - 0x3000) >> 1] >> ((a & 1) * 8);
    switch (a) {
        case 0x3030: return g->sfr & 0x7e;
        case 0x3031: {
            uint8_t status = (g->sfr >> 8) & 0x9f;
            g->sfr &= ~GSU_IRQ;
            cart_irq(c, false);
            return status;
        }
        case 0x3034: return g->pbr;
        case 0x3036: return g->rombr;
        case 0x303b: return gsu_v4(g) ? 4 : 1;
        case 0x303c: return g->rambr;
        case 0x303e: return g->cbr;
        case 0x303f: return g->cbr >> 8;
        default: return 0;
    }
}

static void write_port(Cart *c, Gsu *g, uint16_t a, uint8_t v) {
    if ((g->sfr & GSU_GO) && a != 0x3030 && a != 0x3031) {
        // The CPU can reclaim either bus while the GSU is running.
        unsigned grants = GSU_RAN | GSU_RON;
        if (a == 0x303a) g->scmr = (g->scmr & ~grants) | (v & grants);
        return;
    }
    if (a >= 0x3100) {
        unsigned i = cache_index(g, a);
        g->cache[i] = v;
        if ((i & 15) == 15) g->valid |= UINT32_C(1) << (i >> 4);
        return;
    }
    if (a < 0x3020) {
        unsigned n = (a - 0x3000) >> 1, shift = 8 * (a & 1);
        g->r[n] = (g->r[n] & ~(255u << shift)) | (v << shift);
        if (n == 14) {
            g->sfr |= GSU_R;
#ifndef GSU_TIMING
            cart_schedule(c, c->snes->cycles + 6);
#endif
        }
        if (a == 0x301f) g->sfr |= GSU_GO;
        return;
    }
    switch (a) {
        case 0x3030:
#ifdef GSU_TIMING
            // MARIO retains the cache base across a software stop.
            if (!(v & GSU_GO)) {
                if (gsu_v4(g)) g->cbr = 0;
                g->valid = 0;
            }
#else
            if ((g->sfr & GSU_GO) && !(v & GSU_GO)) {
                g->cbr = 0;
                g->valid = 0;
            }
#endif
            // R belongs to the ROM buffer. A status write cannot start a fetch.
            g->sfr = (g->sfr & 0xff40) | (v & 0x3e);
            break;
        case 0x3031:
            // Only a device completion can assert the external IRQ line.
            g->sfr = (g->sfr & 0x00ff) | ((v & 0x9f) << 8);
            break;
        case 0x3033: g->bramr = v & 1; break;
        case 0x3034:
            g->pbr = v & 0x7f;
            g->valid = 0;
            break;
        case 0x3037: g->cfgr = v & 0xa0; break;
        case 0x3038: g->scbr = v; break;
        case 0x3039: g->clsr = v & 1; break;
        case 0x303a: g->scmr = v & 0x3f; break;
    }
}

// Normalize the CPU and DMA views to a physical RAM offset. The small
// mirror always selects the first 8 KiB, independent of RAMBR.
static int ram_offset(const Gsu *g, uint8_t bank, uint16_t a) {
    if (!gsu_v4(g)) return bank >= 0x60 ? (int)a : -1;
    if (bank < 0x40 && a >= 0x6000 && a < 0x8000) return a - 0x6000;
    if (bank == 0x70 || bank == 0x71) return ((bank & 1) << 16) | a;
    return -1;
}

static uint8_t cpu_bank(const Gsu *g, uint8_t bank, uint16_t a) {
#ifdef GSU_VARIANTS
    // The upper CPU banks on 1CB have no second ROM or RAM fitted.
    if (g->model == 2 && (bank >= 0xc0 || a >= 0x8000)) return bank;
#else
    (void)g;
    (void)a;
#endif
    return bank & 0x7f;
}
static uint8_t cpu_read_board(Cart *c, uint8_t bank, uint16_t a) {
    Gsu *g = c->deviceState;
    bank = cpu_bank(g, bank, a);
    if (bank < 0x40 && a >= 0x3000 && a <= 0x32ff) return read_port(c, g, a);
    bool linear = gsu_v4(g) && bank >= 0x40 && bank < 0x60;
    if (linear || (bank < (gsu_v4(g) ? 0x40 : 0x20) && a >= 0x8000)) {
        if (owns(g, GSU_RON)) {
            // With ROM granted, the CPU sees repeating interrupt vectors
            // pointing into the first page of the WRAM mirror.
            if (a & 1) return 1;
            switch (a & 15) {
                case 4: return 4;
                case 10: return 8;
                case 14: return 12;
                default: return 0;
            }
        }
        unsigned offset = linear ? ((bank & 31) << 16) | a : bank * 0x8000 + (a & 0x7fff);
        return c->rom[offset & (c->romSize - 1)];
    }
    int ram = ram_offset(g, bank, a);
    if (ram >= 0 && !owns(g, GSU_RAN)) return c->ram[ram & (c->ramSize - 1)];
    return c->snes->openBus;
}

static void cpu_write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    Gsu *g = c->deviceState;
    bank = cpu_bank(g, bank, a);
    if (bank < 0x40 && a >= 0x3000 && a <= 0x32ff) {
#ifdef GSU_TIMING
        bool running = g->sfr & GSU_GO;
#endif
        write_port(c, g, a, v);
#ifdef GSU_TIMING
        gsu_port_changed(c, a, running);
#elif defined(GSU_CPU)
        if ((g->sfr & GSU_GO) && c->snes->cartEvent == UINT64_MAX)
            cart_schedule(c, c->snes->cycles + 6);
        if (!(g->sfr & (GSU_GO | GSU_R)) && c->snes->cartEvent != UINT64_MAX)
            cart_schedule(c, UINT64_MAX);
#endif
    }
    int ram = ram_offset(g, bank, a);
    if (ram >= 0 && !owns(g, GSU_RAN)) c->ram[ram & (c->ramSize - 1)] = v;
}

static void state(Cart *c, StateHandler *sh) {
    Gsu *g = c->deviceState;
    sh_handleWordArray(sh, g->r, 16);
    sh_handleWords(sh, &g->sfr, &g->cbr, NULL);
    sh_handleBytes(sh, &g->pbr, &g->rombr, &g->rambr, &g->bramr, &g->cfgr,
                   &g->scbr, &g->clsr, &g->scmr, &g->romData, NULL);
#ifdef GSU_CPU
    sh_handleWords(sh, &g->ramaddr, NULL);
    sh_handleBytes(sh, &g->pipeline, &g->src, &g->dst, &g->colr, &g->por, NULL);
#endif
    sh_handleByteArray(sh, g->cache, sizeof g->cache);
    sh_handleInts(sh, &g->valid, NULL);
#ifdef GSU_TIMING
    gsu_timing_state(c, sh);
#endif
}

const CartDevice *gsu_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice mario = {
#ifdef GSU_PIXELS
        .version = 4,
#elif defined(GSU_TIMING)
        .version = 3,
#elif defined(GSU_CPU)
        .version = 2,
#else
        .version = 1,
#endif
        .mapper = 5, .bytes = sizeof(Gsu), .ramBytes = 32768,
        .reset = reset, .sync = gsu_sync, .read = cpu_read_board,
        .write = cpu_write_board, .state = state,
    };
    if (offset != 0x7fc0 || h[0x15] != 0x20) return NULL;
    if (h[0x17] < 9 || h[0x17] > 11 || length != (1024u << h[0x17])) return NULL;
    unsigned check = h[0x1c] | (h[0x1d] << 8);
    unsigned sum = h[0x1e] | (h[0x1f] << 8);
    if (check + sum != 0xffff) return NULL;
    if (h[0x16] == 0x13) return h[0x17] <= 10 && !h[0x18] ? &mario : NULL;
#ifdef GSU_VARIANTS
    // Require an extended header before consulting $7FBD. The 1CA and
    // 1CB layouts have distinct CPU mirrors even with identical RAM sizes.
    if (h[0x1a] != 0x33) return NULL;
    unsigned exponent = h[-3];
    // Distinct snapshot IDs also guard the two 64 KiB battery layouts.
#define BOARD(chip, kib, saved) { .mapper = 5, .model = chip, .version = 4 + chip, \
    .bytes = sizeof(Gsu), .ramBytes = (kib) * 1024, .battery = saved, \
    .reset = reset, .sync = gsu_sync, .read = cpu_read_board, \
    .write = cpu_write_board, .state = state }
    static const CartDevice ca32 = BOARD(1, 32, false), ca64 = BOARD(1, 64, false);
    static const CartDevice cb64 = BOARD(2, 64, false), cb128 = BOARD(2, 128, false);
    static const CartDevice ca6b = BOARD(1, 64, true), cb5b = BOARD(2, 32, true);
    static const CartDevice cb7b64 = BOARD(2, 64, true), cb7b128 = BOARD(2, 128, true);
#undef BOARD
    if (h[0x16] == 0x14 && !h[0x18]) {
        if (exponent == 5) return &ca32;
        // $14/$06 can describe either PCB. Infer 1CB for 2 MiB payloads.
        if (exponent == 6) return length == 0x200000 ? &cb64 : &ca64;
        if (exponent == 7) return &cb128;
    }
    if (h[0x16] == 0x15) {
        if (!h[0x18] && exponent == 5) return &cb5b;
        if (!h[0x18] && exponent == 6) return &ca6b;
        // 1CB7B uses $10 in the ordinary RAM byte, not a size exponent.
        if (h[0x18] == 0x10 && exponent == 6) return &cb7b64;
        if (h[0x18] == 0x10 && exponent == 7) return &cb7b128;
    }
#endif
    return NULL;
}
