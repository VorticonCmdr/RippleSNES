// Original MARIO pixel unit. The primary row collects PLOTs while the
// secondary row drains over the cartridge RAM bus. See docs/g30.md.
#include "gsu.h"
#include <stddef.h>

enum { IDLE, MERGE, WRITE, READ, READY };
enum { OPAQUE = 1, DITHER = 2, FREEZE = 8, OBJECT = 16 };
enum { PLANE_CLOCKS = 6 };

static GsuRow locate(const Gsu *g, uint8_t x, uint8_t y) {
    static const uint8_t depths[] = {2, 4, 4, 8};
    unsigned depth = depths[g->scmr & 3];
    unsigned height = ((g->scmr >> 2) & 1) | ((g->scmr >> 4) & 2);
    unsigned col = x >> 3, row = y >> 3, tile;
    if (height == 3 || (g->por & OBJECT)) {
        // Four 128x128 quadrants. Each contains 16x16 tiles in row order.
        unsigned quadrant = (row / 16) * 2 + col / 16;
        tile = 256 * quadrant + 16 * (row % 16) + col % 16;
    } else {
        tile = col * (16 + 4 * height) + row;
    }
    unsigned base = (unsigned)g->scbr * 1024 + tile * (8 * depth);
    return (GsuRow){.address = base + 2 * (y & 7), .depth = depth};
}

bool gsu_pixel_busy(const Gsu *g) {
    return g->pixels.phase != IDLE && g->pixels.phase != READY;
}

void gsu_pixel_resume(Gsu *g, uint64_t now) {
    if (gsu_pixel_busy(g) && !g->timing.pixelAt && (g->scmr & GSU_RAN))
        g->timing.pixelAt = now + PLANE_CLOCKS;
}

static void drain(Gsu *g) {
    GsuPixels *p = &g->pixels;
    p->secondary = p->primary;
    p->primary = (GsuRow){0};
    p->plane = 0;
    p->phase = p->secondary.mask == 255 ? WRITE : MERGE;
    // A cached instruction hands the row off on the next core tick.
    uint64_t start = g->timing.at;
    if (!g->timing.external && !p->flushing) start += g->clsr ? 1 : 2;
    gsu_pixel_resume(g, start);
}

static bool plot(Gsu *g, GsuRow row, unsigned bit) {
    GsuRow *active = &g->pixels.primary;
    uint8_t color = g->colr;
    unsigned mask = row.depth == 2 ? 3 : row.depth == 4 || (g->por & FREEZE) ? 15 : 255;
    if (!(g->por & OPAQUE) && !(color & mask)) return true;
    if (row.depth != 8 && (g->por & DITHER) && ((g->r[1] ^ g->r[2]) & 1))
        color >>= 4;

    if (active->mask && (active->address != row.address || active->depth != row.depth)) {
        if (gsu_pixel_busy(g)) return false;
        drain(g);
    }
    if (!active->mask) *active = row;
    // A blocked eighth pixel must be retried before R1 is advanced.
    if ((active->mask | bit) == 255 && gsu_pixel_busy(g)) return false;
    active->mask |= bit;
    for (unsigned i = 0; i < row.depth; ++i) {
        if (color & (1u << i)) active->planes[i] |= bit;
        else active->planes[i] &= ~bit;
    }
    if (active->mask == 255) drain(g);
    return true;
}

bool gsu_pixel(Gsu *g, bool read, uint16_t *value) {
    GsuPixels *p = &g->pixels;
    unsigned bit = 0x80u >> (g->r[1] & 7);
    GsuRow row = locate(g, g->r[1], g->r[2]);
    if (!read) return plot(g, row, bit);
    if (p->phase == READY) {
        *value = p->result;
        p->phase = IDLE;
        return true;
    }
    if (gsu_pixel_busy(g) || !(g->scmr & GSU_RAN)) return false;
    if (p->primary.mask) {
        p->flushing = 1;
        drain(g);
        return false;
    }
    // RPIX always reconstructs the pixel from RAM, even at the last
    // plotted coordinate. Only write the destination after the last plane.
    p->secondary = row;
    p->secondary.mask = bit;
    p->plane = p->result = 0;
    p->phase = READ;
    // MARIO polling loops show a fixed three plane passes for RPIX.
    // Charge the two flush passes only if we did not already run them.
    unsigned setup = g->clsr ? 1 : 2;
    if (g->timing.external) setup += g->clsr ? 5 : 6;
    if (!p->flushing) setup += 2 * row.depth * PLANE_CLOCKS;
    p->flushing = 0;
    g->timing.pixelAt = g->timing.at + setup + PLANE_CLOCKS;
    return false;
}

void gsu_pixel_edge(Cart *c, Gsu *g, uint64_t now) {
    GsuPixels *p = &g->pixels;
    GsuRow *r = &p->secondary;
    g->timing.pixelAt = 0;
    if (!(g->scmr & GSU_RAN)) return;
    // SNES bitplanes come in pairs, separated by the eight scanlines
    // of a tile. The board maps the address onto its physical RAM.
    unsigned plane = p->plane;
    unsigned address = 0x700000 + r->address + (plane / 2) * 16 + (plane & 1);
    uint8_t data;
    if (p->phase == WRITE) {
        if (!gsu_write(c, address, r->planes[plane])) return;
    } else {
        if (!gsu_read(c, address, &data)) return;
        if (p->phase == MERGE) r->planes[plane] |= data & ~r->mask;
        else if (data & r->mask) p->result |= 1u << plane;
    }
    if (++p->plane == r->depth) {
        p->plane = 0;
        if (p->phase == MERGE) p->phase = WRITE;
        else p->phase = p->phase == READ ? READY : IDLE;
    }
    gsu_pixel_resume(g, now);
}

static void row_state(GsuRow *r, StateHandler *sh) {
    sh_handleWords(sh, &r->address, NULL);
    sh_handleBytes(sh, &r->depth, &r->mask, NULL);
    sh_handleByteArray(sh, r->planes, 8);
}

void gsu_pixel_state(Gsu *g, StateHandler *sh) {
    GsuPixels *p = &g->pixels;
    row_state(&p->primary, sh);
    row_state(&p->secondary, sh);
    sh_handleBytes(sh, &p->phase, &p->plane, &p->result, &p->flushing, NULL);
    sh_handleLongLongs(sh, &g->timing.pixelAt, NULL);
    if (!sh->saving && (p->phase > READY || p->primary.depth > 8 ||
        p->secondary.depth > 8 || (gsu_pixel_busy(g) && p->plane >= p->secondary.depth) ||
        (g->timing.pixelAt && !gsu_pixel_busy(g)))) {
        *p = (GsuPixels){0};
        g->timing.pixelAt = 0;
    }
}
