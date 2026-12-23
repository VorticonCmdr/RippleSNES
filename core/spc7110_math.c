// G70. Latch the result separately so that the last completed value
// remains readable until the deadline, even if operands change.
#include "spc7110.h"
#include <string.h>

static int64_t operand(uint32_t x, unsigned width, bool sign) {
    return sign && x >> (width-1) ? x - (INT64_C(1)<<width) : x;
}

void spc_math_write(Cart *c, unsigned index, uint8_t value) {
    Spc7110 *d = c->deviceState;
    uint8_t *r = d->alu;
    if (index == 14) r[index] = value & 1;
    if (index >= 8) return;
    r[index] = value;
    if (index != 5 && index != 7) return;
    bool divide = index == 7;
    uint32_t x = spc_word(r);
    if (divide) x |= (uint32_t)spc_word(r+2)<<16;
    int64_t a = operand(x,divide ? 32 : 16,r[14]);
    int64_t b = operand(spc_word(r+index-1),16,r[14]);
    uint32_t result = divide ? (b ? a/b : 0) : a*b;
    spc_set_word(d->pending,result);
    spc_set_word(d->pending+2,result>>16);
    if (divide) spc_set_word(d->pending+4,b ? a%b : a);
    else memcpy(d->pending+4,r+12,2);
    r[15] |= divide ? 0x80 : 0x81;
    d->mathDue = c->snes->cycles + (divide ? 40 : 30);
    spc_schedule(c);
}
