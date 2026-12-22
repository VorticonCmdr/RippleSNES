#ifdef SCAN_HYBRID
#include "mode1.h"
#endif

// One bit per BGMODE. A scanline is either rendered in full here or
// handed straight back to the original pixel path before touching the row.
static bool scan_supported(const Ppu *ppu) {
    return !ppu->forcedBlank && ppu->mode < 8 && (SCAN_MODES & (1u << ppu->mode));
}

static inline bool scan_enabled(const Ppu *ppu, int layer) {
    const Layer *l = &ppu->layer[layer];
#ifdef ACTIVE_LAYERS
    return l->mainScreenEnabled || (ppu->cache.needSub && l->subScreenEnabled);
#else
    return l->mainScreenEnabled || l->subScreenEnabled;
#endif
}

typedef struct {
    uint32_t code;
    int flip;
#ifdef TILE_ROWS
    const TileRow *pixels;
#else
    unsigned a, b, c, d;
#endif
} TileSpan;

// Select one physical eight-pixel row. Large maps wrap at the end of
// each quadrant. Flipping a 16-wide or 16-high entry swaps its subtiles.
static inline bool scan_fetch(Ppu *p, int layer, int x, int y, bool hires,
                              const uint32_t rank[4], TileSpan *span) {
    const BgLayer *bg = &p->bgLayer[layer];
    int tx = x >> (hires || bg->bigTiles ? 4 : 3);
    int ty = y >> (bg->bigTiles ? 4 : 3);
    unsigned map = bg->tilemapAdr + (ty & 31) * 32 + (tx & 31);
    if ((tx & 32) && bg->tilemapWider) map += 1024;
    if ((ty & 32) && bg->tilemapHigher) map += bg->tilemapWider ? 2048 : 1024;
    unsigned tile = p->vram[map & 0x7fff];
    unsigned number = tile & 1023;
    bool horizontal = tile & 0x4000, vertical = tile & 0x8000;
    if ((hires || bg->bigTiles) && (!!(x & 8) != horizontal)) ++number;
    if (bg->bigTiles && (!!(y & 8) != vertical)) number += 16;
    int depth = bitDepthsPerMode[p->mode][layer];
    unsigned palette = (tile >> 10) & 7;
    if (!p->mode) palette += 8 * layer;
    span->code = rank[(tile >> 13) & 1] | (layer << LAYER_SHIFT) | (palette << depth);
    span->flip = horizontal ? 0 : 7;
    unsigned row = (y & 7) ^ (vertical ? 7 : 0);
    unsigned addr = (bg->tileAdr + (number & 1023) * 4 * depth + row) & 0x7fff;
#ifdef TILE_ROWS
    span->pixels = tile_row(p, addr, depth);
    return !span->pixels->empty;
#else
    // Tile alignment ensures all plane pairs are in the same VRAM bank.
    span->a = p->vram[addr];
    span->b = depth >= 4 ? p->vram[addr + 8] : 0;
    span->c = depth == 8 ? p->vram[addr + 16] : 0;
    span->d = depth == 8 ? p->vram[addr + 24] : 0;
    return span->a | span->b | span->c | span->d;
#endif
}

static inline unsigned scan_index(const TileSpan *s, int col) {
    int bit = col ^ s->flip;
#ifdef TILE_ROWS
    return s->pixels->pixel[bit];
#else
    unsigned pairs = ((s->a >> bit) & 0x101) | (((s->b >> bit) & 0x101) << 2) |
                     (((s->c >> bit) & 0x101) << 4) | (((s->d >> bit) & 0x101) << 6);
    return (uint8_t)(pairs | (pairs >> 7));
#endif
}

// A hires BG supplies a different texel to each screen. The reference
// samples even columns on both screens whenever the mosaic bit is set.
static inline void scan_hires(Ppu *p, Scanline *row, int layer, int x,
                              const TileSpan *s, int col) {
    const Layer *l = &p->layer[layer];
    if (l->mainScreenEnabled) {
        unsigned index = scan_index(s, col + !p->bgLayer[layer].mosaicEnabled);
        uint32_t pixel = s->code | index;
        if (index && pixel > row->main[x] &&
            (!l->mainScreenWindowed || !ppu_getWindowState(p, layer, x)))
            row->main[x] = pixel;
    }
    if (l->subScreenEnabled) {
        unsigned index = scan_index(s, col);
        uint32_t pixel = s->code | index;
        if (index && pixel > row->sub[x] &&
            (!l->subScreenWindowed || !ppu_getWindowState(p, layer, x)))
            row->sub[x] = pixel;
    }
}

static void scan_tiles(Ppu *p, Scanline *row, int line, int layer,
                       const uint32_t rank[4], bool hires, bool offsets) {
    const BgLayer *bg = &p->bgLayer[layer];
    int group = bg->mosaicEnabled ? p->mosaicSize : 1;
    if (group > 1) line -= (line - p->mosaicStartLine) % group;
    if (hires && p->interlace)
        line = line * 2 + (!p->evenFrame && !bg->mosaicEnabled);
    for (int x = 0; x < 256;) {
        int sx = (x + bg->hScroll) << hires;
        int sy = line + bg->vScroll;
        // The reference offset lookup changes at 8-dot boundaries (16
        // samples in Mode 6) and preserves the low bits within a column.
        if (offsets) ppu_handleOPT(p, layer, &sx, &sy);
        int start = sx & 7;
        int end = x + (group > 1 ? group : ((8 - start) >> hires));
        if (end > 256) end = 256;
        TileSpan span;
        if (!scan_fetch(p, layer, sx & 1023, sy & 1023, hires, rank, &span)) {
            x = end;
        } else if (group > 1) {
            unsigned index = scan_index(&span, start);
            if (index)
                for (int i = x; i < end; i++) scan_paint(p, row, layer, i, span.code | index);
            x = end;
        } else if (hires) {
            for (int col = start; x < end; x++, col += 2)
                scan_hires(p, row, layer, x, &span, col);
        } else {
#if defined(SIMD_DECODE) || defined(SIMD_MASKS)
            if (end - x == 8) {
                simd_tile(p, row, layer, x, span.code, span.flip, span.a, span.b, span.c, span.d);
                x = end;
                continue;
            }
#endif
            for (int col = start; x < end; x++, col++) {
                unsigned index = scan_index(&span, col);
                if (index) scan_paint(p, row, layer, x, span.code | index);
            }
        }
    }
}

// Layer 0 gives the raw affine byte, including EXTBG's priority bit.
// Share the sample across screens and both backgrounds when their
// horizontal mosaic grids agree. The original start calculation also
// updates the serialized Mode 7 state, even with both backgrounds off.
static void scan_affine(Ppu *p, Scanline *row, int line, const uint32_t rank[5][4]) {
    ppu_calculateMode7Starts(p, line);
    bool first = scan_enabled(p, 0), second = p->m7extBg && scan_enabled(p, 1);
    if (!first && !second) return;
    int a = p->bgLayer[0].mosaicEnabled ? p->mosaicSize : 1;
    int b = p->bgLayer[1].mosaicEnabled ? p->mosaicSize : 1;
    int step = first && second && a != b ? 1 : (first ? a : b);
    for (int x = 0; x < 256; x += step) {
        unsigned raw = ppu_getPixelForMode7(p, x, 0, false);
        unsigned bg = raw, ext = raw;
        if (first && second && a != b) {
            unsigned snapped = ppu_getPixelForMode7(p, x - x % p->mosaicSize, 0, false);
            if (a > 1) bg = snapped;
            else ext = snapped;
        }
        int end = x + step > 256 ? 256 : x + step;
        for (int i = x; i < end; ++i) {
            if (first && bg) scan_paint(p, row, 0, i, rank[0][0] | bg);
            if (second && (ext & 127))
                scan_paint(p, row, 1, i, rank[1][ext >> 7] | (1 << LAYER_SHIFT) | (ext & 127));
        }
    }
}

static void scan_backgrounds(Ppu *p, Scanline *row, int line, int mode,
                             const uint32_t rank[5][4]) {
    if (p->mode == 7) {
        scan_affine(p, row, line, rank);
        return;
    }
    for (int layer = 0; layer < 4; layer++) {
        if (bitDepthsPerMode[mode][layer] == 5 || !scan_enabled(p, layer)) continue;
#ifdef SCAN_HYBRID
        // Keep the cheaper fixed-depth decoder on ordinary Mode 1 layers.
        // Another layer on the same line may still use big tiles or mosaic.
        const BgLayer *bg = &p->bgLayer[layer];
        if (p->mode == 1 && !bg->bigTiles && (!bg->mosaicEnabled || p->mosaicSize == 1)) {
            mode1_background(p, row, layer, line, rank[layer]);
            continue;
        }
#endif
        bool hires = mode == 5 || mode == 6;
        bool offsets = mode == 2 || mode == 4 || mode == 6;
        scan_tiles(p, row, line, layer, rank[layer], hires, offsets);
    }
}
