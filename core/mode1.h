// Original guarded Mode 1 path for the G1 comparison build.
#ifndef SCAN_MODES
#ifdef MODE1_COMPARE
// In lockstep and differential tests only the candidate uses this path.
bool mode1_candidate(const Ppu *ppu);
#endif

static bool scan_supported(const Ppu *ppu) {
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

#endif

static void mode1_background(Ppu *ppu, Scanline *row, int layer, int line,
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
        uint32_t code = rank[(tile >> 13) & 1] | (layer << LAYER_SHIFT) | palette;
        int flip = (tile & 0x4000) ? 0 : 7;
#if defined(SIMD_DECODE) || defined(SIMD_MASKS)
        if (end - x == 8) {
            simd_tile(ppu, row, layer, x, code, flip, lo, hi, 0, 0);
            x = end;
            continue;
        }
#endif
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
            if (index) scan_paint(ppu, row, layer, x, code | index);
        }
    }
}
