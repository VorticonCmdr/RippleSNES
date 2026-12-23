#ifndef RIPPLE_DSP4_ROAD_H
#define RIPPLE_DSP4_ROAD_H

static uint32_t wide(const Dsp4 *d, unsigned i) {
    return word(d,i) | (word(d,i+1) << 16);
}

// Q15 arithmetic with explicit floor for negative products. Coordinates
// are signed words. Q16 accumulators wrap modulo 2^32.
static int q15(int a, int b) {
    int p = a*b;
    return p < 0 ? -1-(~p / 32768) : p / 32768;
}
static int reciprocal(int n) {
    if (n <= 0) return 0;
    return s16(32768 / (n > 63 ? 63 : n));
}

static int road_input(unsigned op, unsigned step) {
    switch (step) {
        case START:
            switch (op) {
                case 1: return 44;
                case 7: return 34;
                case 13: return 42;
                case 15: return 46;
                case 16: return 36;
                default: return -1;
            }
        case LIGHT1: case LIGHT2: case LIGHT3: case LIGHT4:
            return op >= 15 ? 4 : -1;
        case DISTANCE: return 2;
        case BRANCH: return op == 1 || op == 15 ? 6 : -1;
        case UPDATE: return op == 7 || op == 16 ? 10 : 6;
        default: return -1;
    }
}

static void road_setup(Dsp4 *d, unsigned i, bool fork) {
    Road *r = &d->road;
    *r = (Road){
        .y=wide(d,i), .x=wide(d,i+6),
        .bottom=arg(d,i+2), .top=arg(d,i+3), .raster=arg(d,i+2),
        .camera=arg(d,i+4)-arg(d,i+5), .center=arg(d,i+8),
        .address=word(d,i+9), .base=arg(d,i+10),
        .old_x=arg(d,i+7), .old_y=arg(d,i+1), .scroll=arg(d,i+10)
    };
    if (fork) {
        r->scale = arg(d,i+11);
        return;
    }
    r->dy = wide(d,i+11);
    r->dx = wide(d,i+13);
    r->scale = arg(d,i+15);
    if (d->op == 13) {
        // Multiplayer uses a single signed Q8 adjustment.
        r->extra = 256u * arg(d,i+17);
        i--;
    } else r->extra = wide(d,i+17);
    r->ay = arg(d,i+19);
    r->ax = arg(d,i+20);
    r->lift = arg(d,i+21);
}

static void road_project(Dsp4 *d, bool fork, unsigned i) {
    Road *r = &d->road;
    if (fork) {
        r->py = s16(arg(d,i) + q15(arg(d,i+1),r->scale));
        r->px = s16(arg(d,i+2) + q15(arg(d,i+3),r->scale));
        // Lit turnoff updates consume ten bytes but retain the initial lift.
        if (d->op != 16 || d->step == START) r->lift = arg(d,i+4);
    } else {
        int x = s16((r->x+r->extra) >> 16), y = s16(r->y >> 16);
        r->px = s16(q15(x,r->scale) + q15(r->offset,r->scale));
        r->py = s16(q15(y,r->scale));
        pair(d,x);
        pair(d,r->px);
        pair(d,y);
    }
    if (fork) pair(d,r->px);
    pair(d,r->py);

    int span = 0;
    if (r->py < r->raster) {
        span = (fork || d->op == 13 ? r->old_y : r->raster) - r->py;
        r->raster = r->py;
    }
    if (r->py < r->top) span = r->old_y - r->top;
    // At most one field of rows per packet, including overscan.
    r->lines = span > 0 && span <= 256 ? span : 0;
    pair(d,r->lines);
}

static void road_rows(Dsp4 *d, bool fork) {
    Road *r = &d->road;
    int end = s16(q15(r->base,r->scale) + r->bottom - r->py);
    unsigned slope = 2u * reciprocal(r->lines);
    uint32_t x = ((unsigned)r->center + r->old_x) * 65536u + 32768;
    uint32_t y = ((unsigned)r->camera + r->scroll + r->lift - r->base)*65536u + 32768;
    for (unsigned j=0;j<r->lines;j++) {
        pair(d,r->address);
        pair(d,y>>16);
        pair(d,x>>16);
        r->address -= 4;
        x += slope * (r->px-r->old_x);
        y += slope * (end-r->scroll);
    }
    r->old_x = r->px;
    r->old_y = r->py;
    r->scroll = end;
    if (!fork) {
        r->dx += 256u*r->ax;
        r->dy += 256u*r->ay;
        r->x += r->dx + r->extra;
        r->y += r->dy;
        r->offset = s16(r->offset + r->drift);
    }
}

static unsigned road_step(Dsp4 *d) {
    Road *r = &d->road;
    bool fork = d->op == 7 || d->op == 16;
    unsigned i = 0;
    switch (d->step) {
        case LIGHT1: case LIGHT2: case LIGHT3: case LIGHT4: {
            unsigned rgb = 0;
            for (unsigned shift=0;shift<15;shift+=5) {
                int channel = (word(d,1) >> shift) & 31;
                rgb |= (q15(channel,arg(d,0)) & 31) << shift;
            }
            pair(d,rgb);
            if (d->step < LIGHT4) return d->step + 1;
            // The final color and the pending row table share one result.
            road_rows(d,fork);
            return DISTANCE;
        }
        case START:
            if (d->op >= 15) i++;
            road_setup(d,i,fork);
            i += 12;
            break;
        case DISTANCE:
            if (word(d,0) == 0x8000) return COMMAND;
            if (!fork && d->op != 13 && word(d,0) == 0x8001) return BRANCH;
            r->scale = arg(d,0);
            return UPDATE;
        case BRANCH:
            r->old_x = s16(r->old_x + q15(arg(d,1),arg(d,0)));
            r->drift = arg(d,2);
            r->offset = s16(arg(d,1) + r->drift);
            return DISTANCE;
        case UPDATE:
            if (!fork) {
                r->extra = 0;
                r->ay = arg(d,0);
                r->ax = arg(d,1);
                r->lift = arg(d,2);
            }
            break;
    }
    road_project(d,fork,i);
    if (d->op >= 15 && r->lines) return LIGHT1;
    road_rows(d,fork);
    return DISTANCE;
}
#endif
