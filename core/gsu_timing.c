// Super FX timing model. All timestamps are SNES master clocks.
// See docs/g29.md for hardware comparisons and the remaining uncertainties.
#include "gsu.h"
#include <stddef.h>

enum { FETCH, HIT, DIRECT, FILL, ISSUE, READ_LOW, READ_HIGH, RETIRE };

#ifdef GSU_BATCH
#define GSU_INLINE static inline __attribute__((always_inline))
#else
#define GSU_INLINE static
#endif

static unsigned tick(const Gsu *g) { return g->clsr ? 1 : 2; }
static unsigned bus(const Gsu *g) { return g->clsr ? 5 : 6; }

static unsigned grant(unsigned bank) {
    if (bank < 0x60) return GSU_RON;
    return (bank & ~1u) == 0x70 ? GSU_RAN : 0;
}

static uint64_t next_event(const GsuTiming *t) {
    uint64_t next = t->at ? t->at : UINT64_MAX;
    if (t->romAt && t->romAt < next) next = t->romAt;
    if (t->ramAt && t->ramAt < next) next = t->ramAt;
#ifdef GSU_PIXELS
    if (t->pixelAt && t->pixelAt < next) next = t->pixelAt;
#endif
    return next;
}

static void schedule(Cart *c) {
    Gsu *g = c->deviceState;
    uint64_t next = next_event(&g->timing);
#ifdef GSU_BATCH
    // The host horizon is independent of internal GSU deadlines.
    c->snes->cartEvent = next;
#else
    if (next != c->snes->cartEvent) cart_schedule(c, next);
#endif
}

static bool uses_rom(unsigned op, unsigned alt) {
    return op == 0xef || (op == 0xdf && alt != 2);
}

static unsigned ram_address(const Gsu *g) {
    return 0x700000 | ((g->rambr & 1u) << 16) | g->timing.address;
}

// A new R14 write replaces any outstanding request, even at the same address.
void gsu_rom_request(Cart *c) {
    Gsu *g = c->deviceState;
    g->sfr |= GSU_R;
    // A version 4 buffer request overlaps another tick in fast mode,
    // two when executing from the external bus.
    unsigned overlap = gsu_v4(g) ? 2 + g->timing.external : 1;
    g->timing.romAt = g->timing.at + 2 * bus(g) - (g->clsr ? overlap : 0);
}

static void read_rom(Cart *c, Gsu *g) {
    g->timing.romAt = 0;
    unsigned a = ((unsigned)g->rombr << 16) | g->r[14];
    if (gsu_read(c, a, &g->romData)) g->sfr &= ~GSU_R;
}

static void write_ram(Cart *c, Gsu *g, uint64_t now) {
    GsuTiming *t = &g->timing;
    t->ramAt = 0;
    if (!gsu_write(c, ram_address(g), t->data)) return;
    if (--t->writes) {
        t->address ^= 1;
        t->data >>= 8;
        t->ramAt = now + bus(g);
    }
}

// Called by the common decoder, once at issue and again at writeback.
// A queued store can overlap subsequent cached instructions. Loads sample
// each byte separately and cannot pass an outstanding write.
bool gsu_transfer(Cart *c, uint16_t address, bool store, bool byte, uint16_t *value) {
    Gsu *g = c->deviceState;
    GsuTiming *t = &g->timing;
    if (t->phase == RETIRE) {
        if (!store) *value = t->data;
        g->ramaddr = address;
        return true;
    }
#ifdef GSU_PIXELS
    if (gsu_pixel_busy(g)) {
        t->at = 0;
        return false;
    }
#endif
    if (t->writes || !(g->scmr & GSU_RAN)) {
        t->at = 0;
        return false;
    }
    unsigned m = bus(g), k = tick(g);
    bool shared = t->external && grant(g->pbr) == GSU_RAN;
    t->address = address;
    if (store) {
        t->writes = byte ? 1 : 2;
        t->data = *value;
        t->ramAt = t->at + m;
        // The RAM command overlaps three internal ticks for a cached
        // byte or four for a word. Shared code has only one per byte.
        unsigned overlap = shared ? t->writes : byte ? 3 : 4;
        unsigned delay = m * t->writes - k * overlap;
        if (gsu_v4(g) && shared && g->clsr) delay = m * t->writes + byte;
        if (!delay) {
            g->ramaddr = address;
            return true;
        }
        t->phase = RETIRE;
        t->at += delay;
    } else {
        // Measured load penalty, including the turnaround when code and
        // operands both use cartridge RAM. Charge it before the low byte.
        unsigned latency = byte ? m + 2 : 2 * m + (2 - k);
        if (shared) latency = byte ? (g->clsr ? 15 : 12) : 16;
        if (gsu_v4(g)) {
            latency = byte ? m + k : 2 * m;
            if (shared && !g->clsr) latency += m;
        }
        t->reads = byte ? 1 : 2;
        t->phase = READ_LOW;
        t->at += latency - (byte ? 0 : m);
    }
    return false;
}

GSU_INLINE void fetch(Gsu *g, uint64_t now) {
    GsuTiming *t = &g->timing;
    uint16_t offset = g->r[15] + t->index - g->cbr;
    bool cached = offset < 512 && (g->valid & (UINT32_C(1) << (offset >> 4)));
    if (cached) {
        // Switching back to cache costs one internal clock. The previous
        // external fetch still occupies the bus during the turnaround.
        // The turnaround also delays an in-flight ROM buffer handoff.
        if (t->external && t->romAt) t->romAt += tick(g);
        t->at = now + (t->external ? 2 : 1) * tick(g);
        t->phase = HIT;
        return;
    }
    unsigned owner = grant(g->pbr);
    if (owner && !(g->scmr & owner)) return;
#ifdef GSU_PIXELS
    if (owner == GSU_RAN && gsu_pixel_busy(g)) return;
#endif
    // A code read can start in the last write slot if its sampling
    // edge is at or after the write. A parked store still owns the bus.
    if (owner == GSU_RAN && t->writes &&
        (!t->ramAt || t->writes > 1 || t->ramAt > now + bus(g))) return;
    if (owner == GSU_RON && (g->sfr & GSU_R)) return;
    if ((g->sfr & GSU_R) && uses_rom(g->pipeline, (g->sfr >> 8) & 3)) return;

    // On version 1 an unaligned entry bypasses an invalid line until
    // execution reaches a 16-byte boundary. Do not fetch backwards.
    t->phase = offset < 512 && (gsu_v4(g) || !(offset & 15)) ? FILL : DIRECT;
    uint64_t start = !t->external && now < t->busFree ? t->busFree : now;
    t->at = start + bus(g);
}

GSU_INLINE void issue(Cart *c, Gsu *g, uint64_t now) {
    GsuTiming *t = &g->timing;
    unsigned op = g->pipeline, alt = (g->sfr >> 8) & 3;
#ifdef GSU_PIXELS
    if (!op && gsu_pixel_busy(g)) return;
    if (op == 0x4c && t->writes) return;
    if ((g->sfr & GSU_R) && uses_rom(op, alt)) return;
#else
    if (op == 0x4c || ((g->sfr & GSU_R) && uses_rom(op, alt))) return;
#endif
    if (t->writes && (!op || (op == 0xdf && alt == 2))) return;
    if (t->phase == ISSUE && ((op >> 4) == 8 || op == 0x9f)) {
        // MARIO's MS bit does not shorten the measured multiplier loops.
        unsigned extra = op == 0x9f ? (t->external ? 8 : 7) * tick(g)
                                    : t->external ? bus(g) : tick(g);
        if (gsu_v4(g)) {
            bool fast = g->cfgr & 0x20;
            if (op == 0x9f)
                extra = (fast ? 3 : 7) * tick(g) + (t->external && !g->clsr ? tick(g) : 0);
            else extra = fast ? 0 : t->external && !g->clsr ? bus(g) : tick(g);
        }
        if (extra) {
            t->phase = RETIRE;
            t->at = now + extra;
            if (t->external) t->busFree = t->at + bus(g);
            return;
        }
    }
    t->at = now; // issue time for buffered requests in the decoder
    if (!gsu_step(c)) return;
    t->at = 0;
    t->index = 0;
    t->phase = FETCH;
    if (!(g->sfr & GSU_GO)) {
        t->external = 0;
        t->busFree = 0;
    }
}

// Run zero-time transitions only. Every path either schedules a strictly
// later clock or parks until an external event (grant or buffer completion).
GSU_INLINE void resume(Cart *c, Gsu *g, uint64_t now) {
    GsuTiming *t = &g->timing;
    if (t->at || !(g->sfr & GSU_GO)) return;
    if (t->phase == ISSUE || t->phase == RETIRE) issue(c, g, now);
#ifdef GSU_PIXELS
    if (t->phase == FETCH && (g->sfr & GSU_GO)) fetch(g, now);
#else
    if (t->phase == FETCH && (g->sfr & GSU_GO) && g->pipeline != 0x4c)
        fetch(g, now);
#endif
}

GSU_INLINE void advance(Cart *c, Gsu *g, uint64_t now) {
    GsuTiming *t = &g->timing;
    t->at = 0;
    if (t->phase == RETIRE || t->phase == ISSUE) return;
    if (t->phase == READ_LOW || t->phase == READ_HIGH) {
        uint8_t value;
        bool high = t->phase == READ_HIGH;
        if (!gsu_read(c, ram_address(g) ^ high, &value)) return;
        t->data = high ? t->data | (value << 8) : value;
        if (--t->reads) {
            t->phase = READ_HIGH;
            t->at = now + bus(g);
        } else t->phase = RETIRE;
        return;
    }
    uint16_t pc = g->r[15] + t->index;
    unsigned offset = (pc - g->cbr) & 511;
    uint8_t value;
    if (t->phase == HIT) {
        value = g->cache[offset];
        t->external = 0;
    } else {
        // Version 4 fills the containing line even for a branch into
        // its middle. Keep the requested byte separate from the fill cursor.
        unsigned requested = offset;
        if (t->phase == FILL) {
            pc &= 0xfff0;
            offset &= ~15u;
        }
        unsigned a = ((unsigned)g->pbr << 16) | (uint16_t)(pc + t->fill);
        if (!gsu_read(c, a, &value)) {
            t->phase = FETCH;
            return;
        }
        if (t->phase == FILL) {
            g->cache[(offset + t->fill) & 511] = value;
            if (++t->fill < 16) {
                t->at = now + bus(g);
                return;
            }
            t->fill = 0;
            g->valid |= UINT32_C(1) << (offset >> 4);
            value = g->cache[requested];
            t->external = 0;
        } else {
            // An overlapping external opcode transfer samples a pending
            // ROM result on a whole bus slot, even in one-clock mode.
            if (!gsu_v4(g) && t->romAt > now && t->romAt - now < bus(g)) t->romAt = now + bus(g);
            t->external = 1;
            t->busFree = now + bus(g);
        }
    }
    t->bytes[t->index++] = value;
    t->phase = t->index > gsu_operands(g->pipeline) ? ISSUE : FETCH;
}

void gsu_sync(Cart *c, uint64_t now) {
    if (c->snes->cartEvent != UINT64_MAX) return;
    Gsu *g = c->deviceState;
    GsuTiming *t = &g->timing;
    // Keep the actual deadline for every step. A host tick may retire
    // two one-clock hits, and a quiet span can cover several ticks.
    uint64_t edge;
    while ((edge = next_event(t)) != UINT64_MAX && edge <= now) {
        // Complete data transfers before a coincident core or host access.
        if (t->romAt == edge) read_rom(c, g);
        if (t->ramAt == edge) write_ram(c, g, edge);
#ifdef GSU_PIXELS
        if (t->pixelAt == edge) gsu_pixel_edge(c, g, edge);
#endif
        if (t->at == edge) advance(c, g, edge);
        resume(c, g, edge);
    }
#ifdef GSU_BATCH
    c->snes->cartEvent = edge;
#else
    schedule(c);
#endif
}

void gsu_port_changed(Cart *c, uint16_t a, bool running) {
    Gsu *g = c->deviceState;
    GsuTiming *t = &g->timing;
    uint64_t now = c->snes->cycles;
    if (!running && (a == 0x301c || a == 0x301d)) t->romAt = now + bus(g);
    if (running && !(g->sfr & GSU_GO)) {
        *t = (GsuTiming){0};
#ifdef GSU_PIXELS
        g->pixels = (GsuPixels){0};
#endif
        g->pipeline = 1;
        g->src = g->dst = 0;
        g->sfr &= ~(GSU_R | 0x1300);
    }
    if (g->sfr & GSU_GO) {
        if ((g->sfr & GSU_R) && !t->romAt) read_rom(c, g);
        if (t->writes && !t->ramAt && (g->scmr & GSU_RAN)) t->ramAt = now + bus(g);
        if (t->reads && !t->at && (g->scmr & GSU_RAN)) t->at = now + bus(g);
#ifdef GSU_PIXELS
        gsu_pixel_resume(g, now);
#endif
        resume(c, g, now);
    }
    schedule(c);
}

void gsu_timing_state(Cart *c, StateHandler *sh) {
    GsuTiming *t = &((Gsu *)c->deviceState)->timing;
    sh_handleLongLongs(sh, &t->at, &t->romAt, &t->ramAt, &t->busFree, NULL);
    sh_handleWords(sh, &t->address, &t->data, NULL);
    sh_handleBytes(sh, &t->phase, &t->index, &t->fill, &t->external, &t->reads, &t->writes, NULL);
    sh_handleByteArray(sh, t->bytes, 3);
#ifdef GSU_PIXELS
    gsu_pixel_state(c->deviceState, sh);
#endif
    if (!sh->saving) {
        // A state file must never let a corrupt fetch index write past
        // the instruction, or replay an arbitrary number of old deadlines.
        if (t->index > 3 || t->fill > 15 || t->phase > RETIRE ||
            t->reads > 2 || t->writes > 2 ||
            (t->index >= 3 && t->phase <= FILL) ||
            (t->ramAt && !t->writes) ||
            ((t->phase == READ_LOW || t->phase == READ_HIGH) != (t->reads != 0)) ||
            next_event(t) <= c->snes->cycles) {
            *t = (GsuTiming){0};
            ((Gsu *)c->deviceState)->sfr &= ~(GSU_GO | GSU_R);
        }
        schedule(c);
    }
}
