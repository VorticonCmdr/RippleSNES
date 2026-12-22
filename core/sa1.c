// G43 host-side probe. Sources and provisional behavior in docs/g43.md.
#include "sa1.h"
#include <stddef.h>

#ifdef SA1_CHARS
#define SA1_VERSION 7
#elif defined(SA1_DMA)
#define SA1_VERSION 6
#elif defined(SA1_MATH)
#define SA1_VERSION 5
#elif defined(SA1_IRQ)
#define SA1_VERSION 4
#elif defined(SA1_TIMING)
#define SA1_VERSION 3
#elif defined(SA1_CPU)
#define SA1_VERSION 2
#else
#define SA1_VERSION 1
#endif

static void reset(Cart *c) {
    *(Sa1 *)c->deviceState = (Sa1){ .banks = {0, 1, 2, 3}, .bwpa = 15, .ccnt = 0x20 };
#ifdef SA1_CPU
    sa1_cpu_init(c);
#endif
}

static void sync_board(Cart *c, uint64_t now) {
#ifdef SA1_TIMING
    sa1_sync(c, now);
#else
    // The second CPU has no execution clock yet.
    (void)c;
    (void)now;
#endif
}

static void state(Cart *c, StateHandler *sh) {
    sa1_fields(c, c->deviceState, sh);
}

void sa1_fields(Cart *c, Sa1 *d, StateHandler *sh) {
    (void)c;
#ifdef SA1_CPU
    sa1_cpu_state(d, sh);
#endif
#ifdef SA1_TIMING
    sa1_timing_state(c, d, sh);
#endif
#ifdef SA1_IRQ
    sa1_irq_state(c, d, sh);
#endif
#ifdef SA1_MATH
    sa1_math_state(c, d, sh);
#endif
#ifdef SA1_DMA
    sa1_dma_state(c, d, sh);
#endif
#ifdef SA1_CHARS
    sa1_char_state(c, d, sh);
#endif
    sh_handleByteArray(sh, d->iram, sizeof d->iram);
    sh_handleByteArray(sh, d->banks, sizeof d->banks);
    sh_handleBytes(sh, &d->bmaps, &d->sbwe, &d->bwpa, &d->siwp, NULL);
    sh_handleByteArray(sh, d->vectors, sizeof d->vectors);
    sh_handleBytes(sh, &d->sie, &d->ccnt, NULL);
    sh_handleWords(sh, &d->entry, NULL);
    sh_handleBools(sh, &d->released, NULL);
}

// Each 1 MiB slot always selects its C0-FF bank group. Bit 7 also
// redirects the corresponding 32 half-banks in 00-3F or 80-BF.
static unsigned rom_offset(const Sa1 *d, uint8_t bank, uint16_t a) {
    if (bank >= 0xc0)
        return ((d->banks[(bank >> 4) & 3] & 7u) << 20) | ((bank & 15u) << 16) | a;
    unsigned slot = (bank >> 6 & 2) | (bank >> 5 & 1);
    unsigned page = d->banks[slot] & 0x80 ? d->banks[slot] & 7 : slot;
    return (page << 20) | ((bank & 31u) << 15) | (a & 0x7fff);
}

#ifdef SA1_CPU
uint8_t sa1_rom_read(const Cart *c, uint8_t bank, uint16_t a) {
    return c->rom[rom_offset(c->deviceState, bank, a) & (c->romSize - 1)];
}
#endif

#ifdef SA1_MATH
uint8_t sa1_rom_bus(const Cart *c, uint32_t address) {
    // Decode each byte through the cartridge ROM map. Never recurse
    // through the CPU bus for an address pointing at an I/O register.
    uint8_t bank = address >> 16;
    uint16_t a = address;
    if (bank >= 0xc0 || (!(bank & 0x40) && a >= 0x8000))
        return sa1_rom_read(c, bank, a);
    return 0xff;
}
#endif

static bool system_bank(uint8_t bank) {
    return !(bank & 0x40);
}

static bool bw_address(Cart *c, uint8_t bank, uint16_t a, unsigned *index) {
    const Sa1 *d = c->deviceState;
    if (bank >= 0x40 && bank <= 0x4f)
        *index = ((bank & 15u) << 16) | a;
    else if (system_bank(bank) && a >= 0x6000 && a < 0x8000)
        *index = ((d->bmaps & 31u) << 13) | (a & 0x1fff);
    else
        return false;
    *index &= c->ramSize - 1;
    return true;
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    const Sa1 *d = c->deviceState;
#ifdef SA1_IRQ
    if (!bank && c->snes->cpu->readingVector) {
        if ((a & 0xffee) == 0xffea && (d->scnt & 0x10)) return d->hostVectors[a & 1];
        if ((a & 0xffee) == 0xffee && (d->scnt & 0x40)) return d->hostVectors[2 + (a & 1)];
    }
#endif
    if (bank >= 0xc0 || (system_bank(bank) && a >= 0x8000))
        return c->rom[rom_offset(d, bank, a) & (c->romSize - 1)];
    if (system_bank(bank)) {
#ifdef SA1_IRQ
        if (a == 0x2300) return d->scnt | d->irq.host;
#elif defined(SA1_CPU)
        if (a == 0x2300) return d->scnt;
#else
        if (a == 0x2300) return 0;
#endif
        if (a >= 0x3000 && a < 0x3800) return d->iram[a & 0x7ff];
    }
    unsigned i;
    if (bw_address(c, bank, a, &i)) return c->ram[i];
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
#ifdef SA1_BUS_TRACE
    sa1_bus_trace(c, true, (bank << 16) | a, v);
#endif
    Sa1 *d = c->deviceState;
    unsigned i;
    if (bw_address(c, bank, a, &i)) {
        // Apply the provisional protection boundary after physical mirroring.
        if ((d->sbwe & 0x80) || i >= (256u << (d->bwpa & 15))) c->ram[i] = v;
        return;
    }
    if (!system_bank(bank)) return;
#ifdef SA1_DMA
    if (a >= 0x2231 && a <= 0x2237) {
        sa1_dma_write(c, a, v, true);
        return;
    }
#endif
    if (a >= 0x3000 && a < 0x3800) {
        if (d->siwp & (1u << ((a - 0x3000) >> 8))) d->iram[a & 0x7ff] = v;
    } else if (a >= 0x2203 && a <= 0x2208) {
        d->vectors[a - 0x2203] = v;
    } else if (a >= 0x2220 && a <= 0x2223) {
        d->banks[a - 0x2220] = v & 0x87;
#ifdef SA1_TIMING
        d->timing.high = 0;
#endif
    } else switch (a) {
        case 0x2200: {
#ifdef SA1_TIMING
            uint8_t previous = d->ccnt;
#endif
#ifdef SA1_CPU
            // Latch the entry at the edge, even if the host edits CRV again
            // before the first CPU step. A level write never restarts STP.
            if ((d->ccnt & 0x20) && !(v & 0x20)) {
                cpu_reset(&d->cpu, true);
#else
            // G43 stops at the first reset release.
            if (!d->released && (d->ccnt & 0x20) && !(v & 0x20)) {
#endif
                d->entry = d->vectors[0] | (d->vectors[1] << 8);
                d->released = true;
            }
            d->ccnt = v;
#ifdef SA1_TIMING
            sa1_control(c, previous);
#ifdef SA1_IRQ
            sa1_irq_host_write(c, a, v);
#endif
#endif
            break;
        }
#ifdef SA1_IRQ
        case 0x2201: case 0x2202: sa1_irq_host_write(c, a, v); break;
#else
        case 0x2201: d->sie = v & 0xa0; break;
#endif
        case 0x2224: d->bmaps = v & 31; break;
        case 0x2226: d->sbwe = v & 0x80; break;
        case 0x2228: d->bwpa = v & 15; break;
        case 0x2229: d->siwp = v; break;
    }
}

const CartDevice *sa1_board(const uint8_t *h, unsigned offset, unsigned length) {
    if (offset != 0x7fc0 || h[0x15] != 0x23 || (h[0x16] != 0x34 && h[0x16] != 0x35))
        return NULL;
    if (h[0x17] < 10 || h[0x17] > 12 || length != (1024u << h[0x17])) return NULL;
    if (h[0x18] < 3 || h[0x18] > 8 || h[0x3d] < 0x80) return NULL;
    if ((h[0x1c] ^ h[0x1e]) != 0xff || (h[0x1d] ^ h[0x1f]) != 0xff) return NULL;
#define BOARD(n, backed) { .mapper = 7, .model = 1, .version = SA1_VERSION, .bytes = sizeof(Sa1), \
    .ramBytes = 1024u << (n), .battery = backed, .reset = reset, .sync = sync_board, \
    .read = read_board, .write = write_board, .state = state }
#define PAIR(n) { BOARD(n, false), BOARD(n, true) }
    static const CartDevice boards[][2] = {
        PAIR(3), PAIR(4), PAIR(5), PAIR(6), PAIR(7), PAIR(8)
    };
#undef PAIR
#undef BOARD
    return &boards[h[0x18] - 3][h[0x16] & 1];
}
