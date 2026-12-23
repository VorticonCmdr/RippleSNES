// Offline Satellaview. 0 disconnected, 1 installed without a signal,
// 2 generated streams on channels 1 and 2, with time on channel 0.
#ifndef RIPPLE_BSX_RECEIVER_H
#define RIPPLE_BSX_RECEIVER_H
#include <stdint.h>
typedef struct {
    uint8_t low, high, prefix, data, flags, packets, index, clock;
    uint8_t time[23];
} BsStream;
typedef struct { BsStream stream[2]; uint8_t led, sound; } Receiver;

static inline void bs_time(uint8_t *p,uint64_t cycles,unsigned seed) {
    // Epoch Sunday 1995-01-01. Use the same NTSC ratio as the ARM probe.
    unsigned seconds=seed+cycles/236250000*11+(cycles%236250000)*11/236250000;
    unsigned days=seconds/86400,year=1995,month=1;
    p[4]=16; p[5]=p[6]=1;
    p[10]=seconds%60; p[11]=seconds/60%60; p[12]=seconds/3600%24;
    p[13]=days%7+1;
    for(;;) {
        const unsigned lengths[]={31,28,31,30,31,30,31,31,30,31,30,31};
        unsigned n=lengths[month-1]+(month==2 && !(year%4) && (year%100 || !(year%400)));
        if (days<n) break;
        days-=n;
        if (++month>12) { month=1; ++year; }
    }
    p[14]=days+1; p[15]=month; p[16]=year; p[17]=year>>8;
}

static inline uint8_t bs_port(Receiver *r,unsigned mode,unsigned reg,int write,uint8_t v,
                              uint64_t cycles,unsigned seed,uint8_t bus) {
    if (!mode) return bus;
    if (reg==0x94) { if (write) r->led=v&15; return r->led; }
    if (reg==0x97) { if (write) r->sound=v; return r->sound; }
    if (reg==0x96 || reg==0x95 || reg==0x98 || reg==0x99) return 0;
    if (reg<0x88 || reg>0x93) return bus;
    unsigned port=(reg-0x88)%6;
    BsStream *s=&r->stream[(reg-0x88)/6];
    unsigned channel=s->low+(s->high<<8);
    if (write) {
        if (port==0 || port==1) {
            if (port==0) s->low=v;
            else s->high=v&63;
            s->packets=s->index=s->clock=s->flags=0;
        }
        if (port==3) s->prefix=v!=0;
        if (port==4) { s->data=v!=0; if (!channel) s->clock=0; }
        return 0;
    }
    if (port<2) return port?s->high:s->low;
    if (mode!=2 || channel>2) return 0;
    switch(port) {
    case 2: return s->prefix && s->data ? (channel?2-s->packets:1):0;
    case 3: {
        if (!s->prefix || (channel && s->packets==2)) return 0;
        uint8_t flag=channel?(s->packets++?128:16):144;
        s->flags|=flag;
        return flag;
    }
    case 4:
        if (!s->data) return 0;
        if (channel) {
            if (s->index>=44) return 255;
            return (channel<<6)+s->index++;
        }
        if (!s->clock) bs_time(s->time,cycles,seed);
        v=s->time[s->clock];
        s->clock=(s->clock+1)%23;
        return v;
    case 5: v=s->flags; s->flags=0; return v;
    }
    return bus;
}
#endif
