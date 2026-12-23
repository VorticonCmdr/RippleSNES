// Sharp S-RTC on SHVC-LJ3R-01. The loader expands the last MiB to four
// copies. Never infer the original cartridge size from the expanded copy.
#include "srtc.h"
#include <stddef.h>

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

static void reset(Cart *c) {
    SharpRtc *r = c->deviceState;
    r->mode = READ;
    r->index = 0;
}
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static void state(Cart *c, StateHandler *sh) {
    SharpRtc *r = c->deviceState;
    sh_handleByteArray(sh,r->reg,13);
    sh_handleBytes(sh,&r->mode,&r->index,NULL);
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
        if (a == 0x2800) return serial_read(c->deviceState);
        if (ram(bank,a)) return c->ram[a & 8191];
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    if (!(bank & 0x40) && a == 0x2801) serial_write(c->deviceState,v);
    if (ram(bank,a)) c->ram[a & 8191] = v;
}

const CartDevice *srtc_board(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice device = {
        .mapper=11, .model=1, .version=2, .bytes=sizeof(SharpRtc), .ramBytes=8192, .battery=true,
        .reset=reset, .sync=sync_board, .read=read_board, .write=write_board, .state=state,
    };
    if (offset != 0x40ffc0 || length != 0x500000 || h[21] != 0x35 || h[22] != 0x55 ||
        h[23] != 13 || h[24] != 3 || h[61] < 128 ||
        (h[28]^h[30]) != 255 || (h[29]^h[31]) != 255) return NULL;
    return &device;
}
