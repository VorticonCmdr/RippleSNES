// G69. The data port is a read-ahead latch. Writing a pointer byte
// does not always refresh the value returned by the next $4810 read.
#include "spc7110.h"

static unsigned pointer(const uint8_t *r) {
    return spc_word(r+1) | (unsigned)r[3] << 16;
}

static void advance(uint8_t *r, unsigned step) {
    unsigned v = pointer(r) + step;
    spc_set_word(r+1,v);
    r[3] = (v >> 16) & 127;
}

static unsigned delta(const uint8_t *r, bool sign) {
    unsigned x = spc_word(r);
    return sign && x >= 0x8000 ? x-65536u : x;
}

static void prefetch(const Cart *c, uint8_t *r) {
    unsigned adjustment = r[8] & 2 ? delta(r+4,r[8]&8) : 0;
    r[0] = spc7110_data(c,pointer(r)+adjustment);
}

static void seek(const Cart *c, uint8_t *r, unsigned trigger) {
    if ((r[8] >> 5) != trigger) return;
    advance(r,delta(r+4,r[8]&8));
    prefetch(c,r);
}

uint8_t spc_port_read(Cart *c, unsigned index) {
    uint8_t *r = ((Spc7110 *)c->deviceState)->port;
    if (index == 10) {
        seek(c,r,3);
        return 0;
    }
    uint8_t result = r[index];
    if (!index) {
        unsigned step = r[8] & 1 ? delta(r+6,r[8]&4) : 1;
        if (r[8] & 16) spc_set_word(r+4,spc_word(r+4)+step);
        else advance(r,step);
        prefetch(c,r);
    }
    return result;
}

void spc_port_write(Cart *c, unsigned index, uint8_t value) {
    uint8_t *r = ((Spc7110 *)c->deviceState)->port;
    r[index] = index == 3 || index == 8 ? value & 127 : value;
    if (index == 3 || index == 8 || (index == 5 && (r[8]&2))) prefetch(c,r);
    if (index == 4 || index == 5) seek(c,r,index-3);
}
