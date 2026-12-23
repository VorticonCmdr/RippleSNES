// G62. Streaming ABS decoder from Andreas Naive's algorithm description.
// See docs/g62.md for the bit order and independent verification.
#include "sdd1_decode.h"

bool sdd1_begin(Sdd1Stream *s, Sdd1Fetch fetch, void *source, uint32_t start) {
    int b = fetch(source, start);
    if (b < 0) return false;
    *s = (Sdd1Stream){.next=start+1, .header=b >> 4, .input=b & 15, .bits=4};
    return true;
}

static int bit(Sdd1Stream *s, Sdd1Fetch fetch, void *source) {
    if (!s->bits) {
        int b = fetch(source, s->next);
        if (b < 0) return -1;
        s->input = b;
        ++s->next;
        s->bits = 8;
    }
    return s->input >> --s->bits & 1;
}

// A context holds its adaptation state in bits 0..5 and its predicted
// symbol in bit 6. All contexts using the same order share a run.
static int symbol(Sdd1Stream *s, Sdd1Fetch fetch, void *source, unsigned plane) {
    static const uint16_t high[] = {0x1c0,0x180,0xc0,0x180};
    static const uint8_t order[] = {
        0, 0,0,0,0, 1,1,1,1, 2,2,2,2, 3,3,3,3, 4,4,5,5,6,6,7,7,
        0,1,2,3,4,5,6,7
    };
    static const uint8_t retreat[] = {1,2,4,8,12,16,18,22};
    unsigned model = s->header & 3, prev = s->history[plane];
    unsigned index = ((plane & 1) << 4) | ((prev & high[model]) >> 5) |
                     (prev & (model == 3 ? 3 : 1));
    unsigned state = s->context[index] & 63, mps = s->context[index] >> 6;
    unsigned k = order[state], mask = 1u << k;
    if (!s->run[k]) {
        int flag = bit(s, fetch, source);
        if (flag < 0) return -1;
        unsigned length = mask;
        if (flag) {
            // The suffix is LSB first. Only the last symbol is surprising.
            for (unsigned j = 0; j < k; ++j) {
                int v = bit(s, fetch, source);
                if (v < 0) return -1;
                length -= (unsigned)v << j;
            }
            s->tail |= mask;
        }
        s->run[k] = length;
    }
    unsigned value = mps;
    if (!--s->run[k]) {
        bool miss = (s->tail & mask) != 0;
        s->tail &= ~mask;
        value ^= miss;
        if (miss && state <= 1) mps ^= 1;
        if (!state) state = 25;
        else if (miss) state = state >= 25 ? retreat[state-25] : state == 1 ? 1 : state-1;
        else state = state == 24 || state == 32 ? 24 : state+1;
        s->context[index] = (mps << 6) | state;
    }
    s->history[plane] = (prev << 1) | value;
    return value;
}

int sdd1_next(Sdd1Stream *s, Sdd1Fetch fetch, void *source) {
    unsigned layout = s->header >> 2;
    unsigned pos = s->position++;
    if (layout == 3) {
        unsigned packed = 0;
        for (unsigned i = 0; i < 8; ++i) {
            int v = symbol(s, fetch, source, i);
            if (v < 0) return -1;
            packed |= (unsigned)v << i;
        }
        return packed;
    }
    if (pos & 1) return s->partner;
    unsigned plane = (pos >> 3) & (layout == 1 ? 6 : layout == 2 ? 2 : 0);
    unsigned a = 0, b = 0;
    for (unsigned i = 0; i < 8; ++i) {
        int x = symbol(s, fetch, source, plane);
        if (x < 0) return -1;
        int y = symbol(s, fetch, source, plane+1);
        if (y < 0) return -1;
        a = a*2 + x;
        b = b*2 + y;
    }
    s->partner = b;
    return a;
}
