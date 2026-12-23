// G68. Register semantics follow the pinned ares model (core/ares.license.txt).
#include "spc7110.h"
#include <stddef.h>
#include <string.h>

#if SPC7110 >= 76 && !defined(SPC_SLOW_ROM)
// One selector covers 128 complete 8 KiB pages. The low-bank aliases
// expose only their upper halves. Mixed MMIO, $50, $58 and SRAM stay
// on the byte path. A disconnected data line returns zero via rom_read.
static void map_slot(Cart *c, unsigned slot) {
    Spc7110 *d = c->deviceState;
    uint8_t *base = c->rom;
    if (slot && !(slot==1 && (d->map[4]&4))) {
        unsigned page = d->map[slot], width = d->map[4]&3;
        unsigned mask = ((1u<<width)-1) & (c->device->model-1);
        base = (page>=4 && width<3) ? NULL : c->rom+((1+(page&mask))<<20);
    }
    for (unsigned i=0;i<128;i++) {
        unsigned index = 128*slot+i;
        uint8_t *ptr = base ? base+(i<<13) : NULL;
        c->pages[0x600+index].read = ptr;
        if (i&4) {
            c->pages[index].read = ptr;
            c->pages[0x400+index].read = ptr;
        }
    }
}

static void map_all(Cart *c) {
    for (unsigned slot=0;slot<4;slot++) map_slot(c,slot);
}
#endif

static void reset(Cart *c) {
    Spc7110 *d = c->deviceState;
    Spc7110 fresh = {.map = {0,0,1,2,0}};
#if SPC7110 >= 73
    if (c->device->model==4) {
        if (d->rtc.initialized) {
            memcpy(fresh.rtc.reg,d->rtc.reg,16);
            fresh.rtc.phase = d->rtc.phase;
            fresh.rtc.resync = d->rtc.resync;
        } else {
            // Fixed start for deterministic runs, 2000-01-01 Saturday.
            uint8_t initial[16] = {[6]=1,[8]=1,[12]=6,[13]=2,[15]=4};
            memcpy(fresh.rtc.reg,initial,16);
        }
        fresh.rtc.initialized = 1;
    }
#endif
    *d = fresh;
#if SPC7110 >= 76 && !defined(SPC_SLOW_ROM)
    map_all(c);
#endif
}

#if SPC7110 >= 70
void spc_schedule(Cart *c) {
    Spc7110 *d = c->deviceState;
    uint64_t next = d->mathDue ? d->mathDue : UINT64_MAX;
#if SPC7110 >= 72
    if (d->decodeDue && d->decodeDue < next) next = d->decodeDue;
#endif
    cart_schedule(c,next);
}
#endif

static void sync_board(Cart *c, uint64_t now) {
#if SPC7110 >= 70
    Spc7110 *d = c->deviceState;
#if SPC7110 >= 72
    if (d->decodeDue && now >= d->decodeDue) {
        d->decodeDue = 0;
        d->dc[12] = 128;
        spc_schedule(c);
    }
#endif
    if (d->mathDue && now >= d->mathDue) {
        memcpy(d->alu+8,d->pending,6);
        d->alu[15] &= 127;
        d->mathDue = 0;
        spc_schedule(c);
    }
#else
    (void)c;
    (void)now;
#endif
}

static void state(Cart *c, StateHandler *sh) {
    spc_fields(c->deviceState,sh,c->device->model==4);
#if SPC7110 >= 76 && !defined(SPC_SLOW_ROM)
    if (!sh->saving) map_all(c);
#endif
}

void spc_fields(Spc7110 *d, StateHandler *sh, bool clock) {
    (void)clock;
    sh_handleByteArray(sh, d->map, 5);
#if SPC7110 >= 69
    sh_handleByteArray(sh, d->port, 9);
#endif
#if SPC7110 >= 70
    sh_handleByteArray(sh, d->alu, 16);
    sh_handleByteArray(sh, d->pending, 6);
    sh_handleLongLongs(sh,&d->mathDue,NULL);
#endif
#if SPC7110 >= 72
    spc_dcu_fields(d,sh);
#endif
#if SPC7110 >= 73
    if (clock) spc_rtc_fields(&d->rtc,sh);
#endif
}

// Decode the configured address lines before mirroring within the
// physical chip. Never index the padding in LakeSnes's expanded image.
uint8_t spc7110_data(const Cart *c, uint32_t address) {
    const Spc7110 *d = c->deviceState;
    unsigned width = d->map[4] & 3;
    if (width < 3 && (address & 0x400000)) return 0;
    unsigned mask = ((1u << width) << 20) - 1;
    unsigned physical = ((unsigned)c->device->model << 20) - 1;
    return c->rom[0x100000 + (address & mask & physical)];
}

static uint8_t rom_read(Cart *c, unsigned bank, unsigned a) {
    const Spc7110 *d = c->deviceState;
    unsigned slot = (bank >> 4) & 3;
    unsigned offset = ((bank & 15) << 16) | a;
    if (!slot || (slot == 1 && (d->map[4] & 4))) return c->rom[offset];
    return spc7110_data(c, (d->map[slot] << 20) | offset);
}

static uint8_t read_board(Cart *c, uint8_t bank, uint16_t a) {
    Spc7110 *d = c->deviceState;
#if SPC7110 >= 72
    if (bank == 0x50) return spc_dcu_read(c,0);
    if (bank == 0x58) return 0;
    if (!(bank&0x40) && a>=0x4800 && a<=0x480c) return spc_dcu_read(c,a&15);
#endif
    if (bank >= 0xc0 || (!(bank & 0x40) && a >= 0x8000)) return rom_read(c,bank,a);
    if (!(bank & 0x40)) {
        if (a >= 0x6000) return d->map[0] & 0x80 ? c->ram[a & 8191] : 0;
#if SPC7110 >= 69
        if ((a >= 0x4810 && a <= 0x4818) || a == 0x481a) return spc_port_read(c,a&15);
#endif
#if SPC7110 >= 70
        if ((a & 0xfff0) == 0x4820) return d->alu[a&15];
#endif
#if SPC7110 >= 73
        if (c->device->model==4 && a>=0x4840 && a<=0x4842) return spc_rtc_read(c,a&3);
#endif
        if (a >= 0x4830 && a <= 0x4834) return d->map[a-0x4830];
    }
    return c->snes->openBus;
}

static void write_board(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    Spc7110 *d = c->deviceState;
    if ((bank & 0x40) || a >= 0x8000) return;
#if SPC7110 >= 72
    if (a>=0x4800 && a<=0x480c) spc_dcu_write(c,a&15,v);
#endif
    if (a >= 0x6000 && (d->map[0] & 0x80)) c->ram[a & 8191] = v;
#if SPC7110 >= 69
    if (a >= 0x4811 && a <= 0x4818) spc_port_write(c,a&15,v);
#endif
#if SPC7110 >= 70
    if ((a & 0xfff0) == 0x4820) spc_math_write(c,a&15,v);
#endif
#if SPC7110 >= 73
    if (c->device->model==4 && a>=0x4840 && a<=0x4842) spc_rtc_write(c,a&3,v);
#endif
#if SPC7110 >= 76 && !defined(SPC_SLOW_ROM)
    if (a >= 0x4830 && a <= 0x4834) {
        unsigned index = a-0x4830;
        v &= index ? 7 : 0x87;
        if (d->map[index]==v) return;
        d->map[index] = v;
        if (index==4) {
            for (unsigned slot=1;slot<4;slot++) map_slot(c,slot);
        } else if (index) map_slot(c,index);
    }
#else
    if (a >= 0x4830 && a <= 0x4834) d->map[a-0x4830] = v & (a == 0x4830 ? 0x87 : 7);
#endif
}

const CartDevice *spc7110_board(const uint8_t *h, unsigned offset, unsigned length) {
    if (offset != 0xffc0 || h[21] != 0x3a || h[24] != 3 || h[61] < 128 ||
        (h[28] ^ h[30]) != 255 || (h[29] ^ h[31]) != 255) return NULL;
#define BOARD(n) { .mapper=10, .model=n, .bytes=sizeof(Spc7110), .version=((SPC7110 >= 75 ? 75 : SPC7110) << 8) | n, \
    .ramBytes=8192, .battery=true, .reset=reset, .sync=sync_board, \
    .read=read_board, .write=write_board, .state=state }
    static const CartDevice small = BOARD(1), medium = BOARD(2), rtc = BOARD(4);
#undef BOARD
    if (h[22] == 0xf5 && length == 0x200000 && h[23] == 11) return &small;
    if (h[22] == 0xf5 && length == 0x300000 && h[23] == 12) return &medium;
    if (h[22] == 0xf9 && length == 0x500000 && h[23] == 13) return &rtc;
    return NULL;
}
