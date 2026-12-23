// Sharp 8 Mbit pack. Command behavior follows the pinned ares bsmemory
// model (ares.license.txt). All state is explicit for partial transfers.
#ifndef RIPPLE_BSX_FLASH_H
#define RIPPLE_BSX_FLASH_H
#include <stdint.h>
#include <string.h>
enum { ARRAY_READ, CHIP_READ, PAGE_READ, STATUS_READ, EXT_READ };
typedef struct {
    uint32_t locked, erased[16];
} PackInfo;
typedef struct {
    uint32_t mode, page, command, phase, count, first, parity;
    uint32_t locks, failed, errors, busy;
    uint8_t buffer[2][256];
} PackIO;

static inline uint8_t flash_read(const PackIO *f,const uint8_t *bytes,unsigned a) {
    unsigned block=a>>16, bit=1u<<block;
    switch (f->mode) {
    case CHIP_READ: return a==0?0xb0:a==1?0xa8:(a&7)==2?0x63:0x20;
    case PAGE_READ: return f->buffer[f->page][a&255];
    case STATUS_READ: return (f->busy?0:128)|(f->failed?48:0);
    case EXT_READ:
        if ((a&65535)==2)
            return (f->busy&bit?0:128)|(f->locks&bit?0:64)|(f->errors&bit?32:0);
        if ((a&65535)==4) return (f->busy?0:128)|(f->failed?32:0)|6|f->page;
        return 0;
    default: return bytes[a];
    }
}
static inline void flash_write(PackIO *f,PackInfo *info,uint8_t *bytes,unsigned a,
                               uint8_t v,int writable) {
    unsigned bit=1u<<(a>>16);
    if (!f->command) {
        switch(v) {
        case 0xff: f->mode=ARRAY_READ; break;
        case 0x90: f->mode=CHIP_READ; break;
        case 0x75: f->mode=PAGE_READ; break;
        case 0x72: f->page^=1; break;
        case 0x70: f->mode=STATUS_READ; break;
        case 0x71: f->mode=EXT_READ; break;
        case 0x50: f->failed=f->errors=0; break;
        case 0x38: case 0x74: case 0xe0: case 0x97: case 0x99:
            f->command=v; f->phase=0; break;
        }
        return;
    }
    unsigned op=f->command;
    f->command=0;
    uint8_t *p=f->buffer[f->page];
    if (op==0x74) { p[a&255]=v; return; }
    if (op==0xe0) {
        if (!f->phase) { f->count=v; f->phase=1; }
        else if (f->phase==1) { f->count|=(unsigned)v<<8; f->phase=2; }
        else {
            p[a&255]=v;
            if (!f->count) return;
            f->count--;
        }
        f->command=op;
        return;
    }
    if (v!=0xd0) { f->failed=1; return; }
    switch(op) {
    case 0x38:
        // Stable synthetic serial for generated packs.
        p[0]=0x4d; p[2]=0x50; p[4]=4; p[6]=0x1a;
        for(unsigned i=0;i<6;i++) p[8+2*i]=0;
        f->page^=1;
        break;
    case 0x97: f->locks=info->locked; break;
    case 0x99:
        p[6]=6; p[7]=0;
        for(unsigned i=0;i<16;i++) {
            uint32_t n=info->erased[i]|0x80000000u;
            for(unsigned j=0;j<4;j++) p[(i>>2)*64+(i&3)*8+j]=n>>(j*8);
        }
        f->page^=1;
        break;
    }
}
#endif
