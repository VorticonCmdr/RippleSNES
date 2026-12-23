#ifndef RIPPLE_DSP3_DECODE_H
#define RIPPLE_DSP3_DECODE_H

enum Field { UPDATE, ABSOLUTE, SMALL, LARGE, WIDTH, LENGTH, PREFIX, SUFFIX, DISTANCE, SHORT_ARG, LONG_ARG };
static unsigned count_bits(const Dsp3 *d) {
    switch (d->field) {
        case UPDATE: return 2;
        case ABSOLUTE: return 9;
        case LARGE: return 4;
        case LENGTH: return 3;
        case PREFIX: return d->prefixBits;
        case SUFFIX: return d->lengths[d->slot];
        case SHORT_ARG: return 8;
        case LONG_ARG: return 12;
        default: return 1;
    }
}
// Keep the unconsumed suffix intact until the entire field fits.
// One refill can finish at most one partial field plus 16 one-bit fields.
static void decode(Dsp3 *d) {
    uint32_t window=((uint32_t)d->high<<16)|d->low;
    while (true) {
        unsigned n=count_bits(d);
        if (d->bits<n) {
            d->phase=REFILL;
            d->status|=NEED_INPUT;
            return;
        }
        d->bits-=n;
        unsigned v=(window>>d->bits)&((1u<<n)-1);
        switch (d->field) {
            case UPDATE:
                if (v!=1) {
                    d->field=v==0 ? ABSOLUTE : v==2 ? SMALL : LARGE;
                    continue;
                }
                ++d->symbol;
                break;
            case ABSOLUTE: d->symbol=v; break;
            case SMALL: d->symbol+=v+2; break;
            case LARGE: d->symbol+=v+4; break;
            case WIDTH:
                d->prefixBits=2+v;
                d->field=LENGTH;
                continue;
            case LENGTH:
                d->lengths[d->slot]=v+1;
                d->starts[d->slot++]=d->span;
                d->span+=2u<<v;
                if (d->slot==(1u<<d->prefixBits)) {
                    d->slot=0;
                    d->field=PREFIX;
                }
                continue;
#if DSP3_STAGE >= 120
            case PREFIX:
                d->slot=v;
                d->field=SUFFIX;
                continue;
            case SUFFIX: {
                unsigned i=d->starts[d->slot]+v;
                if (i>=d->size) { idle(d); return; }
                v=d->codes[i];
                if (v>255) {
                    d->field=DISTANCE;
                    d->data=v+0x7f02;
                    d->phase=RESUME;
                    return;
                }
                // fall through
            }
            case SHORT_ARG: case LONG_ARG:
                d->data=v;
                d->field=PREFIX;
                d->phase=--d->remaining ? RESUME : RESULT;
                return;
            case DISTANCE:
                d->field=v ? LONG_ARG : SHORT_ARG;
                continue;
#endif
            default:
                idle(d);
                return;
        }
        d->codes[d->index++]=d->symbol;
        d->field=d->index==d->size ? WIDTH : UPDATE;
    }
}
#endif
