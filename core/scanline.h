// Shared by the original guarded Mode 1 path and G6. The LakeSnes
// compositor still handles clipping, math, brightness and output packing.
typedef struct {
    uint32_t main[256], sub[256];
} Scanline;

// Higher priority ranks occupy bits 16 and up. Zero means backdrop.
// Eight-bit backgrounds can carry three extra palette bits for direct color.
#ifdef SCAN_MODES
enum { LAYER_SHIFT = 12 };
#else
enum { LAYER_SHIFT = 8 };
#endif

static inline void scan_paint(Ppu *ppu, Scanline *row, int layer, int x, uint32_t pixel) {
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

#if defined(SIMD_DECODE) || defined(SIMD_MASKS)
#include "simd_tiles.h"
#endif

#ifdef SCAN_MODES
#include "background.h"
#else
#include "mode1.h"
#endif

static void scan_render(Ppu *ppu, int line, Scanline *row) {
    // Rebuild rank at every line, including the two alternate priority tables.
    int mode = ppu->mode;
    if (mode == 1 && ppu->bg3priority) mode = 8;
    if (mode == 7 && ppu->m7extBg) mode = 9;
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
#ifdef SCAN_MODES
    scan_backgrounds(ppu, row, line, mode, rank);
#else
    for (int l = 0; l < 3; l++) {
        if (ppu->layer[l].mainScreenEnabled || ppu->layer[l].subScreenEnabled)
            mode1_background(ppu, row, l, line, rank[l]);
    }
#endif
    if (ppu->layer[4].mainScreenEnabled || ppu->layer[4].subScreenEnabled) {
        for (int x = 0; x < 256; x++) {
            unsigned obj = ppu->objPixelBuffer[x];
            if (!obj) continue;
            // LakeSnes excludes sprite palettes 0–3 from color math (layer 6).
            unsigned layer = obj < 0xc0 ? 6 : 4;
            scan_paint(ppu, row, 4, x, rank[4][ppu->objPriorityBuffer[x]] | (layer << LAYER_SHIFT) | obj);
        }
    }
}

static inline int scan_color(const Ppu *ppu, uint32_t pixel, int *r, int *g, int *b) {
    unsigned layer = pixel ? (pixel >> LAYER_SHIFT) & 7 : 5;
#ifdef SCAN_MODES
    if (ppu->directColor && layer == 0 && bitDepthsPerMode[ppu->mode][0] == 8) {
        *r = ((pixel & 7) << 2) | ((pixel & 0x100) >> 7);
        *g = ((pixel & 0x38) >> 1) | ((pixel & 0x200) >> 8);
        *b = ((pixel & 0xc0) >> 3) | ((pixel & 0x400) >> 8);
        return layer;
    }
#endif
    unsigned color = ppu->cgram[pixel & 255];
    *r = color & 31;
    *g = (color >> 5) & 31;
    *b = (color >> 10) & 31;
    return layer;
}

#ifdef SIMD_CONVERT
#include "simd_color.h"
#endif
