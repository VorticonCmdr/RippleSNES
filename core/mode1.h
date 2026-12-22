// Included by the optional LakeSnes ppu.c patch. The stock compositor still
// handles clipping, color math, brightness and the final output format.
#ifndef MODE1_H
#define MODE1_H

typedef struct {
    // Zero denotes the backdrop. Higher ranks win, then the low two bytes
    // identify the color-math layer and CGRAM index. Each rank is unique.
    uint32_t main[256], sub[256];
} Mode1Row;

#ifdef MODE1_COMPARE
// In lockstep and differential tests only the candidate uses this path.
bool mode1_candidate(const Ppu *ppu);
#endif

static bool mode1_supported(const Ppu *ppu) {
    if (ppu->mode != 1 || ppu->forcedBlank || ppu->pseudoHires || ppu->interlace ||
        ppu->objInterlace || ppu->overscan || ppu->directColor) return false;
    for (int i = 0; i < 3; i++) {
        const BgLayer *bg = &ppu->bgLayer[i];
        if (bg->bigTiles || (bg->mosaicEnabled && ppu->mosaicSize > 1)) return false;
    }
#ifdef MODE1_COMPARE
    return mode1_candidate(ppu);
#else
    return true;
#endif
}

static inline void mode1_paint(Ppu *ppu, Mode1Row *row, int layer, int x, uint32_t pixel) {
    const Layer *l = &ppu->layer[layer];
    if (l->mainScreenEnabled && pixel > row->main[x] &&
        (!l->mainScreenWindowed || !ppu_getWindowState(ppu, layer, x)))
        row->main[x] = pixel;
#ifdef ACTIVE_LAYERS
    if (!ppu->cache.needSub) return;
#endif
    if (l->subScreenEnabled && pixel > row->sub[x] &&
        (!l->subScreenWindowed || !ppu_getWindowState(ppu, layer, x)))
        row->sub[x] = pixel;
}

static void mode1_background(Ppu *ppu, Mode1Row *row, int layer, int line,
                             const uint32_t rank[4]) {
    const BgLayer *bg = &ppu->bgLayer[layer];
    // BG1 and BG2 use four bitplanes. BG3 has two.
    int depth = layer == 2 ? 2 : 4;
    int y = line + bg->vScroll;
    int base = bg->tilemapAdr + ((y >> 3) & 31) * 32;
    if (bg->tilemapHigher && (y & 256)) base += bg->tilemapWider ? 2048 : 1024;

    for (int x = 0; x < 256;) {
        int sx = x + bg->hScroll;
        int map = base + ((sx >> 3) & 31);
        if (bg->tilemapWider && (sx & 256)) map += 1024;
        unsigned tile = ppu->vram[map & 0x7fff];
        int ty = (y & 7) ^ ((tile & 0x8000) ? 7 : 0);
        int addr = bg->tileAdr + (tile & 0x3ff) * 4 * depth + ty;
#ifdef TILE_ROWS
        const TileRow *pixels = tile_row(ppu, addr, depth);
        bool empty = pixels->empty;
#else
        unsigned lo = ppu->vram[addr & 0x7fff];
        unsigned hi = depth == 2 ? 0 : ppu->vram[(addr + 8) & 0x7fff];

        bool empty = !(lo | hi);
#endif
        // Scroll can split a tile at either side of the visible line.
        int end = x + 8 - (sx & 7);
        if (end > 256) end = 256;
        if (empty) {
            x = end;
            continue;
        }
        unsigned palette = ((tile >> 10) & 7) << depth;
        uint32_t code = rank[(tile >> 13) & 1] | (layer << 8) | palette;
        int flip = (tile & 0x4000) ? 0 : 7;
        for (int col = sx & 7; x < end; x++, col++) {
            // Each VRAM word packs two planes, one in each byte.
            int shift = col ^ flip;
#ifdef TILE_ROWS
            unsigned index = pixels->pixel[shift];
#else
            unsigned a = lo >> shift, b = hi >> shift;
            unsigned index = (a & 1) | (((a >> 8) & 1) << 1) |
                             ((b & 1) << 2) | (((b >> 8) & 1) << 3);
#endif
            if (index) mode1_paint(ppu, row, layer, x, code | index);
        }
    }
}

static void mode1_render(Ppu *ppu, int line, Mode1Row *row) {
    // Rebuild every scanline. Scroll, VRAM and layer settings can change
    // mid-frame. Reuse LakeSnes's exact layer ordering for both BG3 settings.
    int mode = ppu->bg3priority ? 8 : 1;
    uint32_t rank[5][4] = {0};
    for (int i = 0; i < layerCountPerMode[mode]; i++) {
        rank[layersPerMode[mode][i]][prioritysPerMode[mode][i]] =
            (uint32_t)(layerCountPerMode[mode] - i) << 16;
    }
#ifdef ACTIVE_LAYERS
    memset(row->main, 0, sizeof row->main);
    if (ppu->cache.needSub) memset(row->sub, 0, sizeof row->sub);
#else
    memset(row, 0, sizeof *row);
#endif
    for (int l = 0; l < 3; l++) {
        if (ppu->layer[l].mainScreenEnabled || ppu->layer[l].subScreenEnabled)
            mode1_background(ppu, row, l, line, rank[l]);
    }
    if (ppu->layer[4].mainScreenEnabled || ppu->layer[4].subScreenEnabled) {
        for (int x = 0; x < 256; x++) {
            unsigned obj = ppu->objPixelBuffer[x];
            if (!obj) continue;
            // LakeSnes excludes sprite palettes 0–3 from color math (layer 6).
            unsigned layer = obj < 0xc0 ? 6 : 4;
            mode1_paint(ppu, row, 4, x, rank[4][ppu->objPriorityBuffer[x]] | (layer << 8) | obj);
        }
    }
}

static inline int mode1_color(const Ppu *ppu, uint32_t pixel, int *r, int *g, int *b) {
    unsigned color = ppu->cgram[pixel & 255];
    *r = color & 31;
    *g = (color >> 5) & 31;
    *b = (color >> 10) & 31;
    return pixel ? ((pixel >> 8) & 7) : 5;
}

#endif
