#ifndef RIPPLE_POINTING_H
#define RIPPLE_POINTING_H

// A request lives on the stack for one real frame. Addresses are WRAM
// offsets. A negative source means the supplied maximum is constant.
typedef struct {
    unsigned address, bytes, fraction, value, limit;
    int source;
} PointAxis;

typedef struct {
    unsigned pc, dp, guard, equals;
    PointAxis x, y;
    bool move, applied;
} Point;

void snes_runPointFrame(Snes *snes, Point *point);

static inline bool point_value(Snes *s, PointAxis axis, unsigned *out) {
    if ((axis.bytes != 1 && axis.bytes != 2) ||
        axis.address > sizeof s->ram - axis.bytes ||
        (axis.fraction != 0 && (axis.fraction != 8 || axis.bytes != 2))) return false;
    unsigned max = axis.limit;
    if (axis.source != -1) {
        if ((unsigned)axis.source >= sizeof s->ram || s->ram[axis.source] <= axis.limit) return false;
        max = s->ram[axis.source] - axis.limit;
    }
    if (max >= (1u << (8 * axis.bytes - axis.fraction))) return false;
    *out = (axis.value > max ? max : axis.value) << axis.fraction;
    return true;
}

static inline void point_store(Snes *s, PointAxis axis, unsigned value) {
    s->ram[axis.address] = value;
    if (axis.bytes == 2) s->ram[axis.address + 1] = value >> 8;
}

// Only the pointed frame enters this path. Check just before opcode fetch,
// including destinations in the middle of a normal eight-instruction group.
static inline void point_try(Snes *s, Point *p) {
    Cpu *cpu = s->cpu;
    if (cpu->pc + (cpu->k << 16) != p->pc || cpu->dp != p->dp ||
        cpu->intWanted || cpu->resetWanted || cpu->stopped || cpu->waiting) return;
    if (p->guard > sizeof s->ram - 2 ||
        (s->ram[p->guard] | (s->ram[p->guard + 1] << 8)) != p->equals) return;
    unsigned x, y;
    if (!point_value(s, p->x, &x) || !point_value(s, p->y, &y)) return;
    if (p->move) {
        point_store(s, p->x, x);
        point_store(s, p->y, y);
    }
    p->applied = true;
}

#endif
