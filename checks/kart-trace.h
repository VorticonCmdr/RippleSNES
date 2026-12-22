// Development probes only. Count bus activity and fingerprint ordered
// commands and data per frame without retaining any cartridge bytes.
#ifndef KART_TRACE_H
#define KART_TRACE_H
#include <stdint.h>

typedef struct {
    uint32_t commands[64], polls, reads, writes, early, rows, stops, order, data;
} KartTrace;

static inline void opcode(KartTrace *t, uint8_t op) {
    ++t->commands[op];
    t->order = t->order * 16777619u ^ (1u + op);
}

static inline void transfer(KartTrace *t, int write, uint8_t byte) {
    if (write) ++t->writes;
    else ++t->reads;
    t->data = t->data * 16777619u ^ (1u + byte + 256u * write);
}
#endif
