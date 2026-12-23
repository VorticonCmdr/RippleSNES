#ifndef RIPPLE_DSP3_SEARCH_H
#define RIPPLE_DSP3_SEARCH_H

#if DSP3_STAGE == 121
// During propagation the reference adds unsigned bytes to the low
// bytes of the previous position. Keep carries for the bounds check.
typedef struct { unsigned x,y; } Point;
static Point step(Point p, unsigned dir) {
    unsigned dx=(dir==2 || dir==3) ? 1 : dir>=5 ? 255 : 0;
    unsigned dy=dir==1 ? 255 : dir>=3 && dir<=5;
    if ((p.x&dx&1) && !dy) dy=256;
    return (Point){(p.x&255)+dx, (p.y&255)+dy};
}
static unsigned at(const Dsp3 *d, Point p) {
    return p.x<d->width && p.y<d->height ? p.y*d->width+p.x : 8192;
}
#else
// Signed, unwrapped neighbours for propagation. Enumeration uses
// the wrapped coordinates in neighbour() separately.
typedef struct { int x,y; } Point;
static Point step(Point p, unsigned dir) {
    int dx=diagnostic(945+2*dir);
    int dy=diagnostic(944+2*dir);
    return (Point){p.x+dx,p.y+dy+(p.x&dx&1)};
}
static unsigned at(const Dsp3 *d, Point p) {
    return (unsigned)p.x<d->width && (unsigned)p.y<d->height ? p.y*d->width+p.x : 8192;
}
#endif
static void relax(Dsp3 *d) {
    Point p={d->origin&255,d->origin>>8};
    for (unsigned r=1;r<d->limit;r++) {
        p.y--;
        for (unsigned side=0;side<6;side++) {
            for (unsigned n=0;n<r;n++) {
                p=step(p,side==5 ? 6 : 5-side);
                unsigned i=at(d,p);
                if (i>=8192 || d->cost[i]>=128 || d->terrain[i]>=64) continue;
                unsigned best=255;
                for (unsigned j=1;j<=6;j++) {
                    unsigned k=at(d,step(p,j));
                    if (k<8192 && (d->terrain[k]<128 || !d->weight[k]) &&
                        d->weight[k]<best) best=d->weight[k];
                }
                if (best<255) d->weight[i]=best+d->cost[i];
            }
        }
    }
}

static void next_cell(Dsp3 *d, bool output) {
    if (!d->left) d->radius++;
    if (d->radius>d->limit) {
        d->left=0;
        d->radius=d->first;
        if (++d->side==6) {
            d->data=65535;
            d->phase=output ? RESULT : SEARCH_DONE;
            return;
        }
    }
    if (!d->left) {
        d->xy=d->origin;
        d->left=d->radius;
        for (unsigned i=0;i<d->radius;i++) d->xy=neighbour(d,d->xy,d->side);
    }
    d->current=cell(d,d->xy);
    if (d->current>=8192) { idle(d); return; }
    d->data=d->current;
    d->phase=output ? SEND_PATH : SEND_CELL;
    d->xy=neighbour(d,d->xy,d->side+2);
    --d->left;
}
static void path_step(Dsp3 *d) {
    unsigned v=d->data, i=d->current;
    switch (d->phase) {
        case ORIGIN:
            i=cell(d,v);
            if (i>=8192) { idle(d); break; }
            d->origin=v;
            d->terrain[i]=d->weight[i]=0;
            d->cost[i]=255;
            d->lastInput=d->lastOutput=0;
            d->data=i;
            d->phase=RESULT;
            break;
        case RINGS: case PATHS: {
            bool output=d->phase==PATHS;
            uint16_t *last=output ? &d->lastOutput : &d->lastInput;
            d->first=v&255;
            if (d->first<=*last) d->first=*last+1;
            d->limit=v>>8;
            if (*last<d->limit) *last=d->limit;
            d->radius=d->first-1;
            d->side=d->left=0;
            next_cell(d,output);
            break;
        }
        case SEND_CELL:
            d->phase=TERRAIN;
            d->status|=BYTE_MODE;
            break;
        case TERRAIN:
            d->terrain[i]=v;
            d->phase=COST;
            d->status|=BYTE_MODE;
            break;
        case COST:
            d->cost[i]=v;
            d->weight[i]=d->radius==1 && !(d->terrain[i]&1) ? d->cost[i] : 255;
            next_cell(d,false);
            break;
        case SEARCH_DONE:
            relax(d);
            d->phase=PATHS;
            break;
        case SEND_PATH:
            d->data=d->weight[i];
            d->phase=SEND_WEIGHT;
            d->status|=BYTE_MODE;
            break;
        case SEND_WEIGHT:
            next_cell(d,true);
            break;
    }
}
#endif
