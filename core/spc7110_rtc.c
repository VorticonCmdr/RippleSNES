// Epson RTC-4513 serial protocol based on ares (ares.license.txt).
// No system clock. Both initial registers and offline seconds come from
// the caller. The console clock owns subsequent calendar progression.
#include "spc7110.h"
#include <stddef.h>

void spc_rtc_fields(SpcRtc *r, StateHandler *sh) {
    sh_handleByteArray(sh,r->reg,16);
    sh_handleBytes(sh,&r->selected,&r->stage,&r->latch,&r->offset,
                   &r->ready,&r->held,&r->resync,&r->initialized,NULL);
    sh_handleInts(sh,&r->phase,&r->wait,NULL);
    sh_handleLongLongs(sh,&r->last,NULL);
}

static unsigned pair(const uint8_t *p, unsigned mask) {
    return p[0]+10*(p[1]&mask);
}

static void store(uint8_t *p, unsigned value, unsigned mask) {
    p[0] = value%10;
    p[1] = (p[1]&~mask) | value/10;
}

static void days(uint8_t *p, unsigned count) {
    if (!count || !(p[13]&2)) return;
    const unsigned lengths[] = {31,28,31,30,31,30,31,31,30,31,30,31};
    unsigned day=pair(p+6,3), month=pair(p+8,1), year=pair(p+10,15)%100;
    if (!month || month>12) month=1;
    p[12] = (p[12]+count)%7;
    day += count;
    for (;;) {
        unsigned length = lengths[month-1]+(month==2 && !(year%4));
        if (day<=length) break;
        day -= length;
        if (++month>12) month=1, year=(year+1)%100;
    }
    store(p+6,day,3);
    store(p+8,month,1);
    store(p+10,year,15);
}

void spc_rtc_advance(SpcRtc *r, uint32_t seconds) {
    uint8_t *p = r->reg;
    if (!seconds || (p[15]&3)) return;
    if (p[13]&1) { r->held=1; return; }
    r->resync = 1;
    unsigned hour = pair(p+4,3);
    if (!(p[15]&4)) hour = hour%12 + ((p[5]&4) ? 12 : 0);
    uint64_t t = (uint64_t)seconds+pair(p,7)+60*pair(p+2,7)+3600*hour;
    store(p,t%60,7);
    store(p+2,(t/60)%60,7);
    hour = (t/3600)%24;
    if (!(p[15]&4)) {
        p[5] = hour>=12 ? 4 : 0;
        hour = (hour+11)%12+1;
    }
    store(p+4,hour,3);
    days(p,t/86400);
}

void spc_rtc_sync(Cart *c) {
    SpcRtc *r = &((Spc7110 *)c->deviceState)->rtc;
    uint64_t now = c->snes->cycles;
    if (now<=r->last) return;
    uint64_t elapsed = now-r->last;
    r->last = now;
    if (r->wait) {
        r->wait = elapsed>=r->wait ? 0 : r->wait-elapsed;
        r->ready = !r->wait;
    }
    unsigned rate = c->snes->palTiming ? 21281370 : 236250000;
    uint64_t phase = r->phase+elapsed*(c->snes->palTiming ? 1 : 11);
    r->phase = phase%rate;
    spc_rtc_advance(r,phase/rate);
}

enum { MODE, SEEK, READ, WRITE };

static void busy(SpcRtc *r) {
    r->ready = 0;
    // Eight ticks at 32768 * 64 Hz, rounded up to a console tick.
    r->wait = 82;
}

uint8_t spc_rtc_read(Cart *c, unsigned port) {
    spc_rtc_sync(c);
    SpcRtc *r = &((Spc7110 *)c->deviceState)->rtc;
    if (!port) return r->selected;
    if (port==2) return r->ready<<7;
    if (r->selected!=1 || !r->ready) return 0;
    if (r->stage==WRITE) return r->latch;
    if (r->stage!=READ) return 0;
    busy(r);
    unsigned i=r->offset;
    r->offset=(i+1)&15;
    uint8_t v=r->reg[i];
    if (i==3 || i==5 || i==7 || i==9 || i==12) v |= r->resync<<3;
    if (i==13) {
        if (r->reg[14]&1) v &= ~4;
        r->reg[i] &= ~4;
    }
    return v;
}

static void write_digit(SpcRtc *r, unsigned i, unsigned v) {
    uint8_t *p = r->reg;
    if (i==3 || i==5 || i==7 || i==9 || i==12) v &= 7;
    if (i==13) v = (v&11) | (p[13]&4);
    p[i]=v;
    if (i==5 || i==15) p[5] &= p[15]&4 ? 3 : 5;
    if (i==15 && (v&1)) p[0]=0, p[1]&=8;
    if (i==13 && !(v&1) && r->held) {
        r->held=0;
        spc_rtc_advance(r,1);
    }
    if (i==13 && (v&8)) {
        p[13] &= 7;
        unsigned up = (p[1]&7)>=3;
        p[0]=0;
        p[1]&=8;
        if (up) spc_rtc_advance(r,60);
    }
}

void spc_rtc_write(Cart *c, unsigned port, uint8_t value) {
    spc_rtc_sync(c);
    SpcRtc *r = &((Spc7110 *)c->deviceState)->rtc;
    value &= 15;
    if (!port) {
        r->selected=value&3;
        if (r->selected!=1) {
            r->stage=MODE;
            r->offset=r->resync=0;
            r->reg[15]&=6;
        }
        r->ready=1;
        r->wait=0;
    } else if (port==1 && r->selected==1 && r->ready) {
        if (r->stage==MODE) {
            if (value!=3 && value!=12) return;
            r->stage=SEEK;
        } else if (r->stage==SEEK) {
            r->stage=r->latch==3 ? WRITE : READ;
            r->offset=value;
        } else if (r->stage==WRITE) {
            write_digit(r,r->offset,value);
            r->offset=(r->offset+1)&15;
        } else return;
        r->latch=value;
        busy(r);
    }
}
