#ifndef RIPPLE_DSP4_STATE_H
#define RIPPLE_DSP4_STATE_H
// Version 1 is the fixed little-endian Wasm record. Validate a copy
// before allowing LakeSnes to modify any part of the live console.
_Static_assert(sizeof(Dsp4)==2356, "DSP-4 save layout changed");

static bool valid_result(const Dsp4 *d) {
    unsigned n = d->length;
    if (!n) return !d->cursor;
    if (n > MAX_RESULT || d->cursor >= n || d->used || d->busy) return false;
    switch (d->step) {
        case COMMAND: return n==2 || n==4 || n==6 || n==8 || n==32;
        case HEADER: return n==2 || n==8 || n==14;
        case ATTR: return n==2;
        case LIGHT1: return n==(d->op==15 ? 10 : 6);
        case LIGHT2: case LIGHT3: case LIGHT4: return n==2;
        case DISTANCE:
            if (d->op==8) return n==2 || !(n%4);
            if (d->op>=15 && d->road.lines) return n==2+6*d->road.lines;
            return n==(d->op==7 || d->op==16 ? 6 : 10)+6*d->road.lines;
        default: return false;
    }
}

bool dsp4_valid_state(const uint8_t *input, unsigned length) {
    enum { CYCLES=74 };
    if (length < CYCLES+8+9+sizeof(Dsp4)) return false;
    Dsp4 d;
    const uint8_t *r = input + length - sizeof d;
    uint64_t now, event;
    memcpy(&d,r,sizeof d);
    memcpy(&now,input+CYCLES,8);
    memcpy(&event,r-9,8);
    if (r[-1] || (now & 1) || now > UINT64_MAX-DELAY) return false;
    if (d.step == COMMAND && d.op) return false;
    int n = needed(d.op,d.step);
    if (n < 0 || d.used > n || d.busy != (d.used == n)) return false;
    if (d.busy) {
        if ((event & 1) || event <= now || event-now > DELAY) return false;
    } else if (event != UINT64_MAX) return false;

    if (d.road.lines>256 || (d.step>=LIGHT1 && !d.road.lines)) return false;
    if (d.view.large>1 || d.count>128 || (d.limit && d.limit!=16 && d.limit!=33)) return false;
    for (unsigned i=0;i<32;i++) if (d.rows[i]>d.limit) return false;
    for (unsigned i=d.count;i<128;i++) if ((d.high[i/4] >> (2*(i%4))) & 3) return false;
    if (!valid_result(&d)) return false;
    for (unsigned i=d.used;i<MAX_PACKET;i++) if (d.input[i]) return false;
    for (unsigned i=d.length;i<MAX_RESULT;i++) if (d.output[i]) return false;
    return true;
}
#endif
