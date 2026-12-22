// Untimed build only. Count paths taken, independently of Chrome samples.
static struct {
    uint32_t blank, active, modes[8], wide, sub, math, clip, window, direct, dim;
    uint32_t simple, objects, chunks, empty, zeroRows;
#ifdef REUSE_PRIORITIES
    uint32_t rebuilds;
#endif
} stats;

__attribute__((export_name("render_counts")))
const void *render_counts(void) { return &stats; }

static void count_line(Ppu *p) {
    ++stats.active;
    ++stats.modes[p->mode];
    stats.wide += !!p->subRow;
    stats.sub += p->cache.needSub;
    bool math = false, window = false;
    for (int i = 0; i < 6; ++i) math |= p->mathEnabled[i];
    math &= p->preventMathMode != 3;
    for (int i = 0; i < 5; ++i) {
        Layer *l = &p->layer[i];
        window |= (l->mainScreenEnabled && l->mainScreenWindowed) ||
                  (p->cache.needSub && l->subScreenEnabled && l->subScreenWindowed);
    }
    bool direct = p->directColor && bitDepthsPerMode[p->mode][0] == 8;
    stats.math += math;
    stats.clip += !!p->clipMode;
    stats.window += window;
    stats.direct += direct;
    stats.dim += p->brightness != 15;
    stats.simple += !direct && !math && !p->clipMode && !p->subRow;
    if (p->layer[4].mainScreenEnabled || p->layer[4].subScreenEnabled) {
        ++stats.objects;
        unsigned occupied = 0;
        for (int i = 0; i < 256; i += 16) {
            occupied += !!wasm_v128_any_true(wasm_v128_load(p->objPixelBuffer + i));
        }
        stats.chunks += 16;
        stats.empty += 16 - occupied;
        stats.zeroRows += !occupied;
    }
}
