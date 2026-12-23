#ifndef RIPPLE_DSP3_STATE_H
#define RIPPLE_DSP3_STATE_H
_Static_assert(sizeof(Dsp3)==33890, "DSP-3 v1 size");

static bool valid_decoder(const Dsp3 *d) {
    if (!d->size || !d->remaining || d->index>d->size) return false;
    unsigned field=d->field;
    if (d->phase==RESUME) {
        if (field!=PREFIX && field!=DISTANCE) return false;
    } else if (d->bits>=count_bits(d)) return false;
    if (field<=LARGE) return d->index<d->size && !d->prefixBits && !d->slot;
    if (d->index!=d->size) return false;
    if (field==WIDTH) return !d->prefixBits && !d->slot;
    if (d->prefixBits!=2 && d->prefixBits!=3) return false;
    unsigned n=1u<<d->prefixBits, total=0;
    if (d->slot>=n) return false;
    if (field==LENGTH) n=d->slot;
    for (unsigned j=0;j<n;j++) {
        unsigned len=d->lengths[j];
        if (!len || len>8 || d->starts[j]!=total) return false;
        total+=1u<<len;
    }
    return total==d->span;
}

static bool valid_phase(const Dsp3 *d) {
    unsigned op=d->opcode;
    switch (d->phase) {
        case IDLE: return !op;
        case RESULT:
            switch (op) {
                case 0: case 1: case 3: case 7: case 12: case 15: case 24:
                case 28: case 30: case 31: case 47: case 56: case 62: return true;
            }
            return false;
        case TEST: return op==12 || op==15;
        case DIMENSIONS: return op==6;
        case DIRECTION: case ADJACENT: return op==7 && d->index<=255;
        case OFFSET: return op==7 || op==3;
        case VERSION: return op==47;
        case DUMP: return op==31 && d->index<1024;
        case ABSORB: return op==16;
        case ZERO_PAIR: return op==28 && d->index<4;
        case COORD: return op==2 && d->index<7;
        case GROUPS: case NEXT_GROUP: return op==24 && !d->index;
        case PIXELS: return op==24 && d->index<4;
        case PLANES: return op==24 && !(d->index&1) && d->index>=2 && d->index<=6;
        case CODES: return op==56 && !d->index;
        case OUTPUTS: return op==56 && d->size && !d->index;
        case REFILL: case RESUME: return op==56 && valid_decoder(d);
        case ORIGIN: return op==62;
        case RINGS: case SEARCH_DONE: case PATHS: return op==30;
        case SEND_CELL: case TERRAIN: case COST: case SEND_PATH: case SEND_WEIGHT:
            return op==30 && d->side<6 && d->first && d->radius>=d->first &&
                   d->left<d->radius && d->current<8192;
        case ANGLE: case ROTATE: return op==1 && d->index<=127;
        case FACTOR: case SECOND: return op<=1 && d->index<=127;
        case PRODUCT: return op==0;
    }
    return false;
}

bool dsp3_valid_state(const uint8_t *input, unsigned length) {
    if (length<74+8+9+sizeof(Dsp3)) return false;
    Dsp3 d;
    const uint8_t *p=input+length-sizeof d;
    uint64_t now,due;
    memcpy(&d,p,sizeof d);
    memcpy(&now,input+74,8);
    memcpy(&due,p-9,8);
    if (p[-1] || (now&1) || now>UINT64_MAX-DELAY) return false;
    if (d.index>1024 || d.width>255 || d.height>255 || d.size>512 ||
        d.slot>7 || d.bits>15 || d.field>LONG_ARG || d.prefixBits>3 ||
        d.first>256 || d.radius>256 || d.left>256 || d.limit>255 ||
        d.side>6 || d.lastInput>255 || d.lastOutput>255) return false;
    for (unsigned j=0;j<8;j++) if (d.lengths[j]>8 || d.starts[j]>2048) return false;
    if (!valid_phase(&d)) return false;
    if (!d.status) return !(due&1) && due>now && due-now<=DELAY;
    if (due!=UINT64_MAX) return false;
    switch (d.phase) {
        case IDLE: case DIRECTION: case TERRAIN: case COST: case SEND_WEIGHT:
            return d.status==(READY|BYTE_MODE);
        default: return (d.status&~HIGH)==(READY|(d.phase==REFILL ? NEED_INPUT : 0));
    }
}
#endif
