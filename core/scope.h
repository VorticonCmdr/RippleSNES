#ifndef RIPPLE_SCOPE_H
#define RIPPLE_SCOPE_H
// Input word 0x40YYXXBB. Coordinates are in the 256 x 240 presented
// raster. BB uses the controller report's upper byte in wire order.
enum { SCOPE_DEVICE=3, GUN_FIRE=128, GUN_CURSOR=64, GUN_TURBO=32,
       GUN_PAUSE=16, GUN_MISS=2, GUN_ACTION=192 };
typedef struct {
    uint8_t x, y, held, pending, armed, low;
#if OBC1 >= 96
    uint32_t next;
#endif
} Scope;

static inline void scope_sample(Scope *g, unsigned word) {
    unsigned held=word & 0xf2;
    unsigned edge=held & ~g->held;
    g->x=word >> 8;
    g->y=word >> 16;
    g->held=held;
    unsigned action=edge & (GUN_ACTION|GUN_PAUSE);
    // Auto-repeat is driven by emulated frames. An extra latch in the
    // same frame must not create another shot.
    if (held & GUN_TURBO) action |= held & GUN_ACTION;
    g->pending |= action;
    g->armed=!!(action & GUN_ACTION) && !(held & GUN_MISS);
}

static inline uint8_t scope_report(const Scope *g) {
    return g->pending | (g->held & (GUN_TURBO|GUN_MISS));
}
#endif
