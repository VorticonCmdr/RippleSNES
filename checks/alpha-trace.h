#ifndef ALPHA_TRACE_H
#define ALPHA_TRACE_H
#include <stdint.h>

// One variable-length packet per frame. Eight request bytes followed by
// the actual decoder output. The private adapter fails on overflow.
typedef struct {
    uint32_t size, requests, bytes, display, pc, line, dot, overflow;
    uint8_t data[131072];
} AlphaTrace;
static inline void alpha_put(AlphaTrace *t, unsigned b) {
    if (t->size == sizeof t->data) t->overflow = 1;
    else t->data[t->size++] = b;
}
static inline void alpha_start(AlphaTrace *t, unsigned i, unsigned a, unsigned n,
                               unsigned port, unsigned mode) {
    ++t->requests;
    alpha_put(t,i);
    alpha_put(t,a);
    alpha_put(t,a>>8);
    alpha_put(t,a>>16);
    alpha_put(t,n);
    alpha_put(t,n>>8);
    alpha_put(t,port);
    alpha_put(t,mode);
}
static inline void alpha_byte(AlphaTrace *t, unsigned b) {
    ++t->bytes;
    alpha_put(t,b);
}
static inline void alpha_display(AlphaTrace *t, unsigned v, unsigned pc, unsigned y, unsigned h) {
    t->display = v+1;
    t->pc = pc;
    t->line = y;
    t->dot = h;
}
#endif
