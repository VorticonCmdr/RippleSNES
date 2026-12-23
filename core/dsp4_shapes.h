#ifndef RIPPLE_DSP4_SHAPES_H
#define RIPPLE_DSP4_SHAPES_H

static int polygon_input(unsigned step) {
    switch (step) {
        case START: return 90;
        case DISTANCE: return 2;
        case UPDATE: return 16;
        default: return -1;
    }
}

static int bound(const Edge *edge, int x) {
    if (x < edge->left) x = edge->left;
    return x > edge->right ? edge->right : x;
}

static void polygon_rows(Dsp4 *d, unsigned i) {
    Shape *p = d->shapes+i;
    int y = arg(d,2*i+1);
    int lines = s16(p->last-y);
    if (lines > 0) p->last = y;
    if (lines < 0 || lines > 256 || y < p->top) lines = 0;
    pair(d,lines);
    unsigned source = i;
    if (lines) {
        unsigned base = 4+2*i;
        // A connecting edge can select the other guide.
        if (word(d,base) == 0xc001 || word(d,base+1) == 0x3fff) source = 1;
        const Shape *guide = d->shapes+source;
        uint32_t pos[2], rate[2];
        for (unsigned j=0;j<2;j++) {
            int env = arg(d,base+j);
            int start = q15(env,guide->plane);
            int a = s16(arg(d,2*source)+start);
            int b = s16(guide->x+q15(env,d->depth));
            pos[j] = 65536u*(p->edge[j].center-guide->x+start);
            rate[j] = (lines == 1 ? 65536u : 2u*reciprocal(lines)) * (b-a);
        }
        p->plane = d->depth;
        for (int k=0;k<lines;k++) {
            pair(d,p->ptr);
            p->ptr -= 4;
            for (unsigned j=0;j<2;j++) {
                pos[j] += rate[j];
                emit(d,bound(&p->edge[j],s16(pos[j]>>16)));
            }
        }
    }
    p->x = arg(d,2*source);
}

static unsigned polygon(Dsp4 *d) {
    if (d->step == START) {
        for (unsigned i=0;i<2;i++) {
            Shape *p = d->shapes+i;
            unsigned k = 2*i;
            p->ptr = word(d,20+k);
            p->top = arg(d,28+k);
            p->plane = arg(d,36);
            p->x = arg(d,37+k);
            p->last = arg(d,38+k);
            for (unsigned j=0;j<2;j++) {
                Edge *e = &p->edge[j];
                e->left = arg(d,4+k+j);
                e->right = arg(d,k+j);
                e->center = arg(d,16+k+j);
                if (!i) emit(d,bound(e,s16(e->center-p->x+arg(d,41+j))));
            }
        }
    } else if (d->step == DISTANCE) {
        d->depth = arg(d,0);
        if (d->depth != -32768) return UPDATE;
        pair(d,0);
        return COMMAND;
    } else {
        polygon_rows(d,0);
        polygon_rows(d,1);
    }
    return DISTANCE;
}

static int object_input(unsigned step) {
    switch (step) {
        case START: case VEHICLE: return 14;
        case OBJECT: case ATTR: case TILE: return 4;
        case TERRAIN: return 10;
        case HEADER: return 2;
        default: return -1;
    }
}

static void tile(Dsp4 *d) {
    View *v = &d->view;
    int x = s16(v->x+arg(d,1)), y = s16(v->y+arg(d,0));
    int margin = v->large ? 15 : 7;
    bool visible = x >= v->left-margin && x <= v->right && y <= v->clip;
    if (visible && y >= v->clip-margin && v->clip >= v->top-margin && v->clip <= v->bottom)
        visible = sprite(d,x,v->clip,238,v->large);
    if (visible && y >= v->top-margin && y <= v->bottom)
        sprite(d,x,y,v->attr+v->delta,v->large);
    pair(d,0);
}

// A record starts with raster and depth. Terrain and cars supply
// different anchors, then share a stream of large and small tiles.
static unsigned project_objects(Dsp4 *d) {
    View *v = &d->view;
    switch (d->step) {
        case START:
            v->cx = arg(d,0);
            v->cy = arg(d,1);
            v->left = arg(d,3);
            v->right = arg(d,4);
            v->top = arg(d,5);
            v->bottom = arg(d,6);
            v->lowest = 256;
            return OBJECT;
        case OBJECT:
            v->row = arg(d,0);
            if (v->row < v->lowest) {
                v->lowest = v->row;
                v->clip = s16(v->cy+v->row);
            }
            d->depth = arg(d,1);
            if (d->depth == -32768) return COMMAND;
            if (!d->depth) return OBJECT;
            return word(d,1) == 0x9000 ? VEHICLE : TERRAIN;
        case VEHICLE: {
            unsigned strength = word(d,0);
            int dx = arg(d,6)-arg(d,4), dy = arg(d,2);
            int x = s16(dx - ((strength * (arg(d,3)-arg(d,4))) >> 16));
            int y = s16(dy - ((strength * (dy-arg(d,1))) >> 16));
            v->x = s16(v->cx+q15(x,arg(d,5)));
            v->y = s16(v->cy+q15(y,arg(d,5)));
            pair(d,x);
            return ATTR;
        }
        case ATTR:
            v->y = s16(v->y+arg(d,0));
            v->attr = word(d,1);
            v->large = 1;
            return HEADER;
        case TERRAIN:
            v->x = s16(v->cx+q15(arg(d,2),d->depth)-arg(d,0));
            v->y = s16(v->cy+v->row+q15(arg(d,3),d->depth));
            v->attr = word(d,4);
            v->large = 1;
            return HEADER;
        case HEADER:
            v->delta = word(d,0);
            if (v->delta == 0x8000) return COMMAND;
            if (!v->delta && v->large) {
                v->large = 0;
                return HEADER;
            }
            switch (v->delta>>8) {
                case 32: case 46: case 64: case 96: case 160: case 192: case 224:
                    return TILE;
                default: return OBJECT;
            }
        case TILE:
            tile(d);
            return HEADER;
        default: return COMMAND;
    }
}
#endif
