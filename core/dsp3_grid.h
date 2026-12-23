#ifndef RIPPLE_DSP3_GRID_H
#define RIPPLE_DSP3_GRID_H

// Reconstruct the $1F diagnostic response by index. See G117 for
// the measured constants and the independent byte comparison.
static int wave(unsigned i) {
    // round(256 * sin(i*pi/64)), reflected into four quadrants.
    static const int16_t quarter[]={
        0,13,25,38,50,62,74,86,98,109,121,132,142,152,162,172,181,
        190,198,206,213,220,226,231,237,241,245,248,251,253,255,256,256
    };
    unsigned j=i&63;
    int v=quarter[j>32 ? 64-j : j];
    if (i>=64) v=-v;
    // The device's quantization differs by one at these samples.
    switch(i) {
        case 51: case 55: case 67: case 75: case 85: case 88: return v+1;
        case 24: case 105: case 114: case 115: case 119: case 121: case 122: return v-1;
        default: return v;
    }
}
static int diagnostic(unsigned i) {
    static const int16_t config[]={0,15,1024,512,320,1024,512,64,
        125,126,126,123,124,125,123,124,2,32,48};
    static const int16_t masks[]={254,-249,2,255,248,7,254,238,2047,512,239,-2048,1792,238};
    static const int8_t delta[][2]={{0,-1},{1,-1},{1,0},{0,1},{-1,0},{-1,-1}};
    if (i<16) return 32768>>i;
    if (i<24) return 2<<(i-16);
    if (i<43) return config[i-24];
    if (i<171) return wave(i-43);
    if (i<176) return ((const int16_t[]){43,127,32,255,-256})[i-171];
    if (i<896) {
        // Two sets of 18 triangular runs packed into 20-word rows.
        unsigned row=(i-176)%360/20, col=(i-176)%20;
        int base=row*(row+1)/2;
        if (row>=15) base-=120;
        else if (row>=11) base-=66;
        if (!col) {
            if (row==17) return -18;
            if (row==10) return -57;
            if (row==14) return -53;
            return base+2*(int)row-66;
        }
        if (col<=row+1) return base+(int)col-1;
        if (col==row+2) return base+(i<536 ? 68 : -340);
        return 0;
    }
    if (i<908) return (i&1) ? (i==897 ? 536 : 176) : 68*(5-(int)(i-896)/2);
    if (i<922) return masks[i-908];
    if (i<970) {
        if (i<946) return ((const int8_t[]){-1,-1,-1,0,0,1,1,1,1,0,0,-1})[(i-922)%12];
        return delta[(i-946)/2%6][!(i&1)];
    }
    if (i<973) return 0;
    if (i<978) return 68*(int)(i-972);
    return -1;
}

static uint16_t cell(const Dsp3 *d, unsigned xy) {
    unsigned index=((xy>>8)*d->width+(xy&255))&32767;
    return index | ((index&16384)<<1);
}
static int wrap(int value, int limit) {
    return value<0 ? value+limit : value>=limit ? value-limit : value;
}
static uint16_t neighbour(const Dsp3 *d, unsigned xy, unsigned direction) {
    unsigned i=(946+2*direction)&1023;
    int x=xy&255, y=xy>>8, dx=diagnostic(i+1);
    y=wrap(y+diagnostic(i)+(x&dx&1),d->height);
    x=wrap(x+dx,d->width);
    return (x&255) | ((y&255)<<8);
}
static void grid_step(Dsp3 *d) {
    unsigned v=d->data;
    switch (d->phase) {
        case DIMENSIONS:
            d->width=v&255;
            d->height=v>>8;
            idle(d);
            break;
        case DIRECTION:
            d->index=v;
            d->phase=ADJACENT;
            break;
        case ADJACENT:
            d->data=neighbour(d,v,d->index);
            d->phase=OFFSET;
            break;
        case OFFSET:
            d->data=cell(d,v);
            d->phase=RESULT;
            break;
        case VERSION:
            d->data=0x0300;
            d->phase=RESULT;
            break;
        case DUMP:
            d->data=diagnostic(d->index++);
            if (d->index==1024) d->phase=RESULT;
            break;
        case ABSORB:
            if (v==65535) idle(d);
            break;
        case ZERO_PAIR:
            if (++d->index>=3) d->data=0;
            if (d->index==4) d->phase=RESULT;
            break;
        case COORD:
            switch (++d->index) {
                case 3: if (v==65535) idle(d); break;
                case 4: d->x=v; break;
                case 5: d->y=v; d->data=1; break;
                case 6: d->data=d->x; break;
                case 7: d->data=d->y; d->index=0; break;
            }
            break;
    }
}
#endif
