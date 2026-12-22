// Included in the temporary ppu.c after LakeSnes's priority and size tables.
static void composition_reset(Ppu *ppu) {
    memset(&ppu->cache, 0, sizeof ppu->cache);
#ifdef WINDOW_SPANS
    ppu->cache.windowDirty = true;
#endif
#ifdef SPRITE_LISTS
    ppu->cache.spriteDirty = true;
#endif
}

#ifdef DECODED_PALETTE
// Keep five bits per component through color math, before brightness.
// Bit 15 stays in the raw word only. Reset clears both arrays to black.
static inline uint32_t palette_rgb(unsigned color) {
    return (color & 0x1f) | ((color & 0x3e0) << 3) | ((color & 0x7c00) << 6);
}
#endif

#ifdef TILE_ROWS
static inline TileRow *tile_slot(Ppu *ppu, unsigned kind, unsigned address) {
    return &ppu->cache.rows[kind][(address ^ (address >> 7)) & 1023];
}

// Tile bases are aligned to 8, 16 or 32 words. Mask out only the plane
// pair bits, retaining the low three row bits. Invalidate all depths since
// any VRAM region may be reinterpreted without rewriting the tile.
static inline void tile_written(Ppu *ppu, unsigned address) {
    for (unsigned kind = 0; kind < 3; ++kind) {
        unsigned row = (address & 0x7fff) & ~((8u << kind) - 8);
        TileRow *entry = tile_slot(ppu, kind, row);
        if (entry->tag == (row | 0x8000)) {
            entry->tag = 0;
#ifdef TILE_STATS
            ++ppu->cache.invalidated[kind];
#endif
        }
    }
}

static inline const TileRow *tile_row(Ppu *ppu, unsigned address, unsigned depth) {
    address &= 0x7fff;
    unsigned kind = depth >> 2;  // 2, 4, 8 bpp
    TileRow *entry = tile_slot(ppu, kind, address);
    if (entry->tag != (address | 0x8000)) {
#ifdef TILE_STATS
        ++ppu->cache.misses[kind];
#endif
        entry->tag = address | 0x8000;
        unsigned a = ppu->vram[address];
        unsigned b = depth >= 4 ? ppu->vram[address + 8] : 0;
        unsigned c = depth == 8 ? ppu->vram[address + 16] : 0;
        unsigned d = depth == 8 ? ppu->vram[address + 24] : 0;
        entry->empty = !(a | b | c | d);
        // A transparent row still has to replace stale pixels in this slot.
        for (int i = 0; i < 8; ++i) {
            unsigned lo = ((a >> i) & 0x101) | (((b >> i) & 0x101) << 2) |
                          (((c >> i) & 0x101) << 4) | (((d >> i) & 0x101) << 6);
            entry->pixel[i] = (uint8_t)(lo | (lo >> 7));
        }
    }
#ifdef TILE_STATS
    else ++ppu->cache.hits[kind];
    if (entry->empty) ++ppu->cache.transparent[kind];
#endif
    return entry;
}
#endif

#ifdef WINDOW_SPANS
static bool window_test(Ppu *ppu, int layer, int x);

static void window_spans(Ppu *ppu) {
    unsigned edges[] = {ppu->window1left, ppu->window1right + 1u,
                        ppu->window2left, ppu->window2right + 1u};
    // At most five spans. Evaluate the original inclusive, inverted and
    // combined window rules once per span, also for the color window.
    for (unsigned x = 0; x < 256;) {
        unsigned end = 256;
        for (int i = 0; i < 4; ++i)
            if (edges[i] > x && edges[i] < end) end = edges[i];
        unsigned mask = 0;
        for (int layer = 0; layer < 6; ++layer)
            mask |= window_test(ppu, layer, x) << layer;
        memset(ppu->cache.windows + x, mask, end - x);
        x = end;
    }
    ppu->cache.windowDirty = false;
}

static bool ppu_getWindowState(Ppu *ppu, int layer, int x) {
    return (ppu->cache.windows[x] >> layer) & 1;
}
#endif

#ifdef ACTIVE_LAYERS
#ifdef REUSE_PRIORITIES
static bool scan_supported(const Ppu *ppu);
#endif
static void active_layers(Ppu *ppu) {
    int mode = ppu->mode;
    if (mode == 1 && ppu->bg3priority) mode = 8;
    if (mode == 7 && ppu->m7extBg) mode = 9;
    bool math = false;
    for (int i = 0; i < 6; ++i) math |= ppu->mathEnabled[i];
    ppu->cache.needSub = ppu->pseudoHires || mode == 5 || mode == 6 ||
        (ppu->addSubscreen && ppu->preventMathMode != 3 && math);
#ifdef REUSE_PRIORITIES
    // Both renderers need the current subscreen decision. Only the pixel
    // fallback walks the ordered layer lists. Use the same guard as runLine.
    if (scan_supported(ppu)) return;
#endif
    for (int sub = 0; sub < 2; ++sub) {
        ScreenPasses *list = &ppu->cache.screen[sub];
        list->count = 0;
        if (sub && !ppu->cache.needSub) continue;
        for (int i = 0; i < layerCountPerMode[mode]; ++i) {
            int id = layersPerMode[mode][i];
            const Layer *layer = &ppu->layer[id];
            if (sub ? layer->subScreenEnabled : layer->mainScreenEnabled) {
                list->pass[list->count++] = (LayerPass){
                    id, prioritysPerMode[mode][i],
                    sub ? layer->subScreenWindowed : layer->mainScreenWindowed
                };
            }
        }
    }
}
#endif

#ifdef SPRITE_LISTS
static void sprite_lists(Ppu *ppu) {
    memset(ppu->cache.sprites, 0, sizeof ppu->cache.sprites);
    for (unsigned id = 0; id < 128; ++id) {
        unsigned attr = ppu->highOam[id >> 2] >> ((id & 3) * 2);
        int size = spriteSizes[ppu->objSize][(attr >> 1) & 1];
        unsigned pos = ppu->oam[id * 2];
        int x = (int)(pos & 255) - ((attr & 1) ? 256 : 0);
        if (x <= -size) continue;
        int height = ppu->objInterlace ? size / 2 : size;
        for (int dy = 0; dy < height; ++dy)
            ppu->cache.sprites[((pos >> 8) + dy) & 255][id >> 5] |= 1u << (id & 31);
    }
    ppu->cache.spriteDirty = false;
}

// Traverse in rotated OAM order, stopping only on a real 33rd sprite.
// The original reverse sliver fetch below still enforces the 34-tile limit.
static int visible_sprites(Ppu *ppu, int line, unsigned first, uint8_t *found) {
    if (ppu->cache.spriteDirty) sprite_lists(ppu);
    const uint32_t *mask = ppu->cache.sprites[line];
    unsigned skip = first & 31;
    int count = 0;
    for (unsigned i = 0; i <= 4; ++i) {
        unsigned word = ((first >> 5) + i) & 3;
        uint32_t bits = mask[word];
        if (!i) bits &= ~0u << skip;
        if (i == 4) bits &= (1u << skip) - 1;
        while (bits) {
            if (count == 32) {
                ppu->rangeOver = true;
                return count;
            }
            found[count++] = (word * 32 + __builtin_ctz(bits)) * 2;
            bits &= bits - 1;
        }
    }
    return count;
}
#endif
