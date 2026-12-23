#ifndef RIPPLE_SDD1_DECODE_H
#define RIPPLE_SDD1_DECODE_H
#include <stdbool.h>
#include <stdint.h>

// No pointers in the stream. The reader belongs to the caller, which can
// change banks between reads. Return -1 on exhausted test input.
typedef int (*Sdd1Fetch)(void *source, uint32_t offset);
typedef struct {
    uint32_t next;
    uint16_t history[8];
    uint8_t run[8], tail, context[32];
    uint8_t header, input, bits, position, partner;
} Sdd1Stream;

bool sdd1_begin(Sdd1Stream *s, Sdd1Fetch fetch, void *source, uint32_t start);
int sdd1_next(Sdd1Stream *s, Sdd1Fetch fetch, void *source);
#endif
