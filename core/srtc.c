// Sharp S-RTC on SHVC-LJ3R-01. The loader expands the last MiB to four
// copies. Never infer the original cartridge size from the expanded copy.
#include "srtc.h"
#include <stddef.h>
#include <string.h>
#include "rtc_time.h"
#if SRTC == 80
#include "../checks/league-trace.h"
LeagueTrace *sharp_trace(void) { return &league; }
#define SAMPLE(op,v) league_sample(op,v)
#else
#define SAMPLE(op,v) (v)
#endif

// Fullsnes serial transactions. A zero index denotes the opening marker.
// Reads outside read mode return zero. The upper bits follow the software
// references until bus measurements are available.
enum { READY, COMMAND, READ, WRITE };

static unsigned pair(const uint8_t *p) { return p[0] + 10*p[1]; }

static unsigned weekday(const uint8_t *p) {
    // Gregorian day number relative to 1 January 1 (Monday).
    static const unsigned offsets[] = {0,31,59,90,120,151,181,212,243,273,304,334};
    unsigned year = 1000 + pair(p+9) + 100*p[11];
    unsigned month = p[8], day = pair(p+6);
    if (!month || month > 12 || !day) return 0;
    unsigned y = year-1;
    unsigned leap = !(year%4) && (year%100 || !(year%400));
    return (y + y/4 - y/100 + y/400 + offsets[month-1] + day + (month>2 && leap))%7;
}

static uint8_t serial_read(SharpRtc *r) {
    if (r->mode != READ) return 0;
    if (r->index == 14) {
        r->index = 0;
        return 15;
    }
    unsigned index = r->index++;
    return index ? r->reg[index-1] : 15;
}

static void serial_write(SharpRtc *r, uint8_t v) {
    v &= 15;
    if (v == 15) return;
    if (v == 13 || v == 14) {
        r->mode = v == 13 ? READ : COMMAND;
        r->index = 0;
    } else if (r->mode == COMMAND) {
        if (v == 4) for (unsigned i=0;i<13;i++) r->reg[i] = 0;
        r->mode = v ? READY : WRITE;
    } else if (r->mode == WRITE && r->index < 12) {
        r->reg[r->index++] = v;
        if (r->index == 12) r->reg[12] = weekday(r->reg);
    }
}

#if SRTC >= 79
static unsigned month_days(unsigned m, unsigned y) {
    static const unsigned days[] = {31,28,31,30,31,30,31,31,30,31,30,31};
    return days[m-1] + (m==2 && !(y%4) && (y%100 || !(y%400)));
}

static void split(uint8_t *p, unsigned value) {
    p[0] = value % 10;
    p[1] = value / 10;
}

void srtc_advance(SharpRtc *r, uint32_t seconds) {
    if (!seconds) return;
    uint8_t *p = r->reg;
    unsigned y = 1000 + pair(p+9) + 100*p[11], m = p[8], d = pair(p+6);
    // Keep an incomplete/cleared date readable until the host sets one.
    if (!m || m>12 || !d || d>month_days(m,y) || pair(p)>=60 ||
        pair(p+2)>=60 || pair(p+4)>=24) return;
    uint64_t t = (uint64_t)seconds + pair(p) + 60*pair(p+2) + 3600*pair(p+4);
    split(p,t%60);
    split(p+2,t/60%60);
    split(p+4,t/3600%24);
    unsigned days = t/86400;
    if (!days) return;
    p[12] = (p[12]+days)%7;
    d += days;
    while (d > month_days(m,y)) {
        d -= month_days(m,y);
        if (++m > 12) {
            m = 1;
            // D, E and F are serial control codes.
            if (++y == 2300) y = 1000;
        }
    }
    split(p+6,d);
    p[8] = m;
    split(p+9,y%100);
    p[11] = (y-1000)/100;
}

void srtc_sync(Cart *c) {
    SharpRtc *r = c->deviceState;
    uint64_t now = c->snes->cycles;
    if (now <= r->last) return;
    uint32_t seconds = rtc_seconds(&r->phase,now-r->last,c->snes->palTiming);
    r->last = now;
    if (seconds) srtc_advance(r,seconds);
}
#endif

static void reset(Cart *c) {
    SharpRtc *r = c->deviceState;
#if SRTC >= 79
    if (!r->initialized) {
        *r = (SharpRtc){.reg={[6]=1,[8]=1,[11]=10,[12]=6}, .initialized=1};
    }
    r->last = 0;
#endif
    r->mode = READ;
    r->index = 0;
}
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static void state(Cart *c, StateHandler *sh) {
    SharpRtc *r = c->deviceState;
    sh_handleByteArray(sh,r->reg,13);
    sh_handleBytes(sh,&r->mode,&r->index,NULL);
#if SRTC >= 79
    sh_handleBytes(sh,&r->initialized,NULL);
    sh_handleInts(sh,&r->phase,NULL);
    sh_handleLongLongs(sh,&r->last,NULL);
#endif
}

static bool ram(unsigned bank, unsigned a) {
    return (bank & 0x60) == 0x20 && a >= 0x6000 && a < 0x8000;
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    if (bank != 0x7e && bank != 0x7f) {
        if ((bank & 0x40) || a >= 0x8000) {
            unsigned base = bank & 0x80 ? 0 : 0x400000;
            return c->rom[base + ((bank & 63) << 16) + a];
        }
        if (a == 0x2800) {
#if SRTC >= 79
            srtc_sync(c);
#endif
            return SAMPLE(0,serial_read(c->deviceState));
        }
        if (ram(bank,a)) return c->ram[a & 8191];
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if (!(bank & 0x40) && a == 0x2801) {
#if SRTC >= 79
        srtc_sync(c);
#endif
        serial_write(c->deviceState,SAMPLE(1,v));
    }
    if (ram(bank,a)) c->ram[a & 8191] = v;
}

const CartDevice *srtc_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=11, .model=1, .version=SRTC>=79 ? 0x4f01 : 2, .bytes=sizeof(SharpRtc), .ramBytes=8192, .battery=true,
        .reset=reset, .sync=sync_board, .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x40ffc0 || length != 0x500000 || h[21] != 0x35 || h[22] != 0x55 ||
        h[23] != 13 || h[24] != 3 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}

#if SRTC >= 81
bool srtc_digits(const uint8_t *p) {
    // Invalid dates can occur between writes. Only payload nibbles and
    // a computed weekday can enter the register file through the bus.
    for (unsigned i=0;i<12;i++) if (p[i]>12) return false;
    return p[12]<=6;
}

bool srtc_valid_state(const uint8_t *data, unsigned length, bool pal) {
    enum { CYCLES=74, RECORD=28 };
    if (length<CYCLES+8+9+RECORD) return false;
    const uint8_t *r=data+length-RECORD;
    uint64_t cycles,last,event;
    uint32_t phase;
    memcpy(&cycles,data+CYCLES,8);
    memcpy(&event,r-9,8);
    memcpy(&phase,r+16,4);
    memcpy(&last,r+20,8);
    if (event!=UINT64_MAX || r[-1] || (cycles&1) || cycles>UINT64_MAX-0x200000 ||
        last!=cycles || phase>=rtc_rate(pal) || r[15]!=1 || !srtc_digits(r)) return false;
    switch (r[13]) {
        case READ: return r[14]<=14;
        case WRITE: return r[14]<=12;
        case READY: case COMMAND: return r[14]==0;
        default: return false;
    }
}
#endif
