#ifndef RIPPLE_SCOPE_BEAM_H
#define RIPPLE_SCOPE_BEAM_H
#include "input.h"

static inline uint8_t receiver_port(const Snes *s) {
    return s->ioPort & (s->input2->scope.low ? 127 : 255);
}

// Aim uses the full presented raster. Hires pixels share one counter dot.
static inline unsigned beam_h(const Snes *s, const Scope *g) {
    unsigned v=g->y-(s->ppu->overscan ? 0u : 7u);
    return v && v <= (s->ppu->overscan ? 239u : 224u) && s->vPos==v
        ? 4u*(g->x+40u) : 0;
}

static inline void receiver_tick(Snes *s) {
    Scope *g=&s->input2->scope;
#if OBC1 >= 96
    if (g->next && !s->hPos && !s->vPos) {
        scope_sample(g,g->next);
        g->next=0;
    }
#endif
    if (!(g->armed | g->low)) return;
    g->low=0;
    if (!g->armed || !s->hPos || s->hPos!=beam_h(s,g)) return;
    g->armed=0;
    if (!s->ppu->forcedBlank && !s->inVblank) {
        ppu_read(s->ppu,0x37);
        g->low=1;
    }
}
#endif
