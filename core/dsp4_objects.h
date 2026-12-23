#ifndef RIPPLE_DSP4_OBJECTS_H
#define RIPPLE_DSP4_OBJECTS_H

// The height budget is expressed in eight-pixel tile rows. A 16x16
// sprite must fit in both rows and consumes two columns in each.
static bool sprite(Dsp4 *d, int x, int y, unsigned attr, bool large) {
    unsigned row = ((unsigned)y >> 3) & 31, below = (row+1) & 31;
    if (d->count >= 128 || (y >= 0 && (y & 511) >= 235)) return false;
    unsigned width = 1u + large;
    if (d->rows[row] + width > d->limit ||
        (large && d->rows[below] + width > d->limit)) return false;
    d->rows[row] += width;
    if (large) d->rows[below] += width;
    unsigned i = d->count++;
    unsigned bits = (unsigned)((unsigned)x > 255) | ((unsigned)large << 1);
    d->high[i/4] |= bits << ((i&3)*2);
    pair(d,1);
    emit(d,x);
    emit(d,y);
    pair(d,attr);
    return true;
}

static void objects(Dsp4 *d) {
    switch (d->op) {
        case 3: case 14:
            memset(d->rows,0,sizeof d->rows);
            d->limit = d->op == 3 ? 33 : 16;
            break;
        case 5:
            d->count = 0;
            memset(d->high,0,sizeof d->high);
            break;
        case 6:
            for (unsigned i=0;i<32;i++) emit(d,d->high[i]);
            break;
        case 10:
            // Expand signed nibbles in the observed word order.
            for (int i=0;i<4;i++) {
                int n = (word(d,1) >> ((i^2)*4)) & 15;
                pair(d,48*((n^8)-8));
            }
            break;
        case 11:
            if (!sprite(d,arg(d,0),arg(d,1),word(d,2),false)) pair(d,0);
            break;
        case 17: {
            unsigned result = 0;
            for (unsigned i=0;i<4;i++)
                result |= (((unsigned)(arg(d,i)*341) >> 14) & 15) << (4*i);
            pair(d,result);
            break;
        }
    }
}
#endif
