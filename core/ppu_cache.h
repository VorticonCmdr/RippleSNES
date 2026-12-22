#ifndef RIPPLE_PPU_CACHE_H
#define RIPPLE_PPU_CACHE_H

// Derived state only. The save format contains the underlying VRAM, OAM,
// CGRAM and registers. Restore invalidates or rebuilds each cache.
#ifdef TILE_ROWS
typedef struct {
    uint16_t tag;
    bool empty;
    uint8_t pixel[8];  // indexed by bit number, shared by both orientations
} TileRow;
#endif

#ifdef ACTIVE_LAYERS
typedef struct {
    uint8_t layer, priority;
    bool windowed;
} LayerPass;
typedef struct {
    LayerPass pass[12];
    unsigned count;
} ScreenPasses;
#endif

typedef struct {
#ifdef TILE_ROWS
    TileRow rows[3][1024];
#ifdef TILE_STATS
    uint32_t hits[3], misses[3], transparent[3], invalidated[3];
#endif
#endif
#ifdef WINDOW_SPANS
    uint8_t windows[256];
    bool windowDirty;
#endif
#ifdef SPRITE_LISTS
    uint32_t sprites[256][4];
    bool spriteDirty;
#endif
#ifdef ACTIVE_LAYERS
    ScreenPasses screen[2];
    bool needSub;
#ifdef REUSE_PRIORITIES
    unsigned rankKey;  // Effective mode + 1. Reset and state restore clear it.
    uint32_t ranks[5][4];
#endif
#endif
#ifdef DECODED_PALETTE
    uint32_t rgb[256];  // RGB555 components in separate byte lanes
#endif
#if !defined(TILE_ROWS) && !defined(WINDOW_SPANS) && !defined(SPRITE_LISTS) && !defined(ACTIVE_LAYERS)
    uint8_t unused;
#endif
} PpuCache;
#endif
