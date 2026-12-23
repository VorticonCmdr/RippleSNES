// Adapted from ares SPC7110 by neviksti and talarubi.
// Copyright (c) 2004-2025 ares team, Near et al. See ares.license.txt.
#include "spc7110_decode.h"

typedef struct { uint8_t probability, next[2]; } Transition;
static const Transition model[53] = {
  {0x5a, { 1, 1}}, {0x25, { 2, 6}}, {0x11, { 3, 8}},
  {0x08, { 4,10}}, {0x03, { 5,12}}, {0x01, { 5,15}},

  {0x5a, { 7, 7}}, {0x3f, { 8,19}}, {0x2c, { 9,21}},
  {0x20, {10,22}}, {0x17, {11,23}}, {0x11, {12,25}},
  {0x0c, {13,26}}, {0x09, {14,28}}, {0x07, {15,29}},
  {0x05, {16,31}}, {0x04, {17,32}}, {0x03, {18,34}},
  {0x02, { 5,35}},

  {0x5a, {20,20}}, {0x48, {21,39}}, {0x3a, {22,40}},
  {0x2e, {23,42}}, {0x26, {24,44}}, {0x1f, {25,45}},
  {0x19, {26,46}}, {0x15, {27,25}}, {0x11, {28,26}},
  {0x0e, {29,26}}, {0x0b, {30,27}}, {0x09, {31,28}},
  {0x08, {32,29}}, {0x07, {33,30}}, {0x05, {34,31}},
  {0x04, {35,33}}, {0x04, {36,33}}, {0x03, {37,34}},
  {0x02, {38,35}}, {0x02, { 5,36}},

  {0x58, {40,39}}, {0x4d, {41,47}}, {0x43, {42,48}},
  {0x3b, {43,49}}, {0x34, {44,50}}, {0x2e, {45,51}},
  {0x29, {46,44}}, {0x25, {24,45}},

  {0x56, {48,47}}, {0x4f, {49,47}}, {0x47, {50,48}},
  {0x41, {51,49}}, {0x3c, {52,50}}, {0x37, {43,51}},
};

static uint64_t front(uint64_t list, unsigned color) {
#ifdef SPC_PACKED_COLORS
    // Find the lowest matching nibble in the color permutation. Borrow
    // can set extra bits above it, which do not affect the first match.
    const uint64_t ones = UINT64_C(0x1111111111111111);
    uint64_t x = list ^ (ones*color);
    uint64_t match = (x-ones) & ~x & (ones<<3);
    if (!match) return list;
    unsigned shift = __builtin_ctzll(match)-3;
    uint64_t hi = (UINT64_MAX-15)<<shift;
    return (list&hi) | ((list<<4)&~hi) | color;
#else
    for (unsigned i=0;i<64;i+=4) if (((list>>i)&15)==color) {
        uint64_t hi = (UINT64_MAX-15)<<i;
        return (list&hi) | ((list<<4)&~hi) | color;
    }
    return list;
#endif
}

static bool decode(SpcStream *s, SpcFetch fetch, void *src) {
    unsigned depth = s->bpp;
    uint32_t planes = 0;
    for (unsigned x=0;x<8;x++) {
        unsigned diff = 0;
        uint64_t order = s->colors;
        if (depth > 1) {
            uint64_t p = s->pixels;
            unsigned a = depth==2 ? (p>>2)&3 : p&15;
            unsigned b = depth==2 ? (p>>14)&3 : (p>>28)&15;
            unsigned c = depth==2 ? (p>>16)&3 : (p>>32)&15;
            diff = b==c ? (a!=b) : a==c ? 2 : a==b ? 3 : 4;
            order = front(front(front(order,c),b),a);
            s->colors = front(s->colors,a);
        }
        for (unsigned plane=0;plane<depth;plane++) {
            unsigned base = 1u << (depth==1 ? x%4 : plane);
            unsigned last = s->history & (base-1);
            unsigned group = depth==1 ? x/4 :
                (depth==2 || (plane>=2 && last<=1)) ? diff : 0;
            uint8_t *ctx = s->context + 15*group + base-1 + last;
            const Transition *m = &model[*ctx&127];
            unsigned split = s->range - m->probability;
            bool high = s->input >= (split<<8);
            s->history = (s->history<<1) | (high ^ (*ctx>>7));
            if (high) s->input -= split<<8;
            s->range = high ? m->probability : split;
            if (s->range < 128) *ctx = (*ctx&128) | m->next[high];
            if (high && m->probability > 0x55) *ctx ^= 128;
            while (s->range < 128) {
                s->range <<= 1;
                s->input <<= 1;
                if (!--s->bits) {
                    int byte = fetch(src,s->next++);
                    if (byte<0) return false;
                    s->input |= byte;
                    s->bits = 8;
                }
            }
        }
        unsigned index = s->history & ((1u<<depth)-1);
        if (depth==1) index ^= (s->pixels>>15)&1;
        unsigned pixel = (order>>(4*index))&15;
        s->pixels = (s->pixels<<depth) | pixel;
        for (unsigned i=0;i<depth;i++) planes |= ((pixel>>(depth-1-i))&1)<<(8*i+7-x);
    }
    s->row = planes;
    return true;
}

bool spc_begin(SpcStream *s, SpcFetch fetch, void *src, uint32_t origin, unsigned mode, uint16_t skip) {
    *s = (SpcStream){.bits=8,.range=256,.colors=UINT64_C(0xfedcba9876543210)};
    if (mode>2) return false;
    int a = fetch(src,origin), b = fetch(src,origin+1);
    if (a<0 || b<0) return false;
    s->input = a*256+b;
    s->next = origin+2;
    s->bpp = 1u<<mode;
    do {
        if (!decode(s,fetch,src)) return false;
    } while (skip--);
    return true;
}

int spc_next(SpcStream *s, SpcFetch fetch, void *src, uint8_t stride) {
    if (!s->bpp) return -1;
    if (!s->pos) {
        for (unsigned y=0;y<8;y++) {
            for (unsigned i=0;i<s->bpp;i++) {
                unsigned pos = s->bpp==1 ? y : (i/2)*16+2*y+i%2;
                s->tile[pos] = s->row>>(8*i);
            }
            for (unsigned i=0;i<stride;i++) if (!decode(s,fetch,src)) return -1;
        }
    }
    int value = s->tile[s->pos];
    s->pos = (s->pos+1)&(8*s->bpp-1);
    return value;
}
