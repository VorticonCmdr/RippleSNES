// G75. Validate detached little-endian device fields before loading.
#include "spc7110.h"
#include <string.h>

static bool valid_stream(const SpcStream *s) {
    if (s->bpp!=1 && s->bpp!=2 && s->bpp!=4) return false;
    if (s->pos>=8*s->bpp || !s->bits || s->bits>8 ||
        s->range<128 || s->range>256 || s->input>=s->range*256u) return false;
    for (unsigned i=0;i<75;i++) if ((s->context[i]&127)>=53) return false;
    unsigned colors = 0;
    for (unsigned i=0;i<16;i++) colors |= 1u<<((s->colors>>(4*i))&15);
    return colors==65535;
}

bool spc_valid_state(uint8_t *state, unsigned length, Cart *c) {
    enum { BASE = 209, CLOCK = 40, CYCLES = 29 + 10 + 3 + 12*2 + 2*4 };
    bool clock = c->device->model==4;
    unsigned size = BASE + (clock ? CLOCK : 0);
    if (length < CYCLES+8+9+size) return false;
    uint8_t *record = state+length-size;
    uint64_t now, event;
    memcpy(&now,state+CYCLES,8);
    memcpy(&event,record-9,8);
    if ((now&1) || now>UINT64_MAX-0x200000 || record[-1]) return false;
    Spc7110 d = {0};
    StateHandler read = {.data=record,.allocSize=size};
    spc_fields(&d,&read,clock);
    if (read.offset!=size || (d.map[0]&~0x87) || d.port[3]>127 || d.port[8]>127) return false;
    for (unsigned i=1;i<5;i++) if (d.map[i]>7) return false;
    if (d.alu[14]>1 || (d.alu[15]&126) || !!d.mathDue!=(d.alu[15]>>7)) return false;
    uint64_t next = UINT64_MAX;
    if (d.mathDue) {
        if ((d.mathDue&1) || d.mathDue<=now || d.mathDue>now+40) return false;
        next = d.mathDue;
    }
    if (d.dc[0] || d.dc[3]>127 || d.dc[8] || d.dc[11]>3 || (d.dc[12]&127) ||
        d.mode>3 || d.origin>0x7fffff) return false;
    if (d.decodeDue) {
        if (d.dc[12] || (d.decodeDue&1) || d.decodeDue<=now || d.decodeDue>now+20) return false;
        if (d.decodeDue<next) next=d.decodeDue;
    }
    if (event!=next) return false;
    if (d.dc[12] || d.decodeDue) {
        if (!valid_stream(&d.stream)) return false;
    } else for (unsigned i=70;i<BASE;i++) if (record[i]) return false;
    if (clock) {
        const SpcRtc *r = &d.rtc;
        for (unsigned i=0;i<16;i++) if (r->reg[i]>15) return false;
        if (r->selected>3 || r->stage>3 || r->latch>15 || r->offset>15 ||
            r->ready>1 || r->held>1 || r->resync>1 || r->initialized!=1 ||
            r->wait>82 || (r->ready && r->wait) || r->last>now || (r->last&1) ||
            r->phase >= (c->snes->palTiming ? 21281370u : 236250000u)) return false;
    }
    return true;
}
