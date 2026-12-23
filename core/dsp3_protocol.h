#ifndef RIPPLE_DSP3_PROTOCOL_H
#define RIPPLE_DSP3_PROTOCOL_H

// The low and high byte share one register, even when direction
// changes between accesses. A complete transfer advances the command.
enum { READY=128, BYTE_MODE=4, HIGH=16, NEED_INPUT=64, DELAY=8 };
enum Phase { IDLE, RESULT, TEST, DIMENSIONS, DIRECTION, ADJACENT, OFFSET, VERSION, DUMP, ABSORB, ZERO_PAIR, COORD, GROUPS, PIXELS, PLANES, NEXT_GROUP, CODES, OUTPUTS, REFILL, RESUME, ORIGIN, RINGS, SEND_CELL, TERRAIN, COST, SEARCH_DONE, PATHS, SEND_PATH, SEND_WEIGHT, ANGLE, FACTOR, PRODUCT, ROTATE, SECOND };
typedef struct {
    uint16_t data, status, phase, opcode;
#if DSP3_STAGE >= 117
    uint16_t index,x,y,width,height;
#endif
#if DSP3_STAGE >= 118
    uint16_t remaining;
    uint8_t planes[8];
#endif
#if DSP3_STAGE >= 119
    uint16_t size, symbol, field, bits, prefixBits, slot, span;
    uint16_t lengths[8], starts[8], codes[512];
    uint16_t low, high;
#endif
#if DSP3_STAGE >= 121
    uint16_t origin, lastInput, lastOutput;
    uint16_t first, radius, limit, side, left, xy, current;
    uint8_t terrain[8192], cost[8192];
    uint16_t weight[8192];
#endif
} Dsp3;

static void idle(Dsp3 *d) {
    d->phase=IDLE;
    d->opcode=0;
    d->data=0x80;
    d->status=READY|BYTE_MODE;
}
#if DSP3_STAGE >= 117
#include "dsp3_grid.h"
#endif
#if DSP3_STAGE >= 119
#include "dsp3_decode.h"
#endif
#if DSP3_STAGE >= 121
#include "dsp3_search.h"
#endif
static void advance(Dsp3 *d) {
    d->status=READY;
    switch (d->phase) {
        case IDLE:
            d->opcode=d->data;
#if DSP3_STAGE >= 117
            d->index=0;
#endif
            switch (d->opcode) {
#if DSP3_STAGE >= 117
                case 0x02: d->phase=COORD; break;
                case 0x03: d->phase=OFFSET; break;
                case 0x06: d->phase=DIMENSIONS; break;
                case 0x07: d->phase=DIRECTION; d->status|=BYTE_MODE; break;
                case 0x0c: d->phase=TEST; break;
                case 0x10: d->phase=ABSORB; break;
                case 0x1c: d->phase=ZERO_PAIR; break;
                case 0x1f: d->phase=DUMP; break;
                case 0x2f: d->phase=VERSION; break;
#endif
#if DSP3_STAGE >= 118
                case 0x18: d->phase=GROUPS; break;
#endif
#if DSP3_STAGE >= 119
                case 0x38: d->phase=CODES; break;
#endif
#if DSP3_STAGE >= 121
                case 0x3e: d->phase=ORIGIN; break;
                case 0x1e: d->phase=RINGS; break;
#endif
#if DSP3_STAGE >= 122
                case 0x00: d->phase=FACTOR; break;
                case 0x01: d->phase=ANGLE; break;
#endif
                case 0x0f: d->phase=TEST; break;
                default:
                    d->opcode=0;
                    d->status|=BYTE_MODE;
                    break;
            }
            break;
#if DSP3_STAGE >= 117
        case DIMENSIONS: case DIRECTION: case ADJACENT: case OFFSET:
        case VERSION: case DUMP: case ABSORB: case ZERO_PAIR: case COORD:
            grid_step(d);
            break;
#endif
#if DSP3_STAGE >= 118
        case GROUPS:
            // As on a 16-bit down counter, zero encodes 65536.
            d->remaining=d->data;
            d->phase=PIXELS;
            break;
        case NEXT_GROUP: d->phase=PIXELS; break;
        case PIXELS:
            if (!d->index) memset(d->planes,0,8);
            for (unsigned j=0;j<8;j++) {
                unsigned pair=((d->data>>j)&1)*2+((d->data>>(j+8))&1);
                d->planes[j]|=pair<<(6-2*d->index);
            }
            if (++d->index<4) break;
            --d->remaining;
            d->phase=PLANES;
            d->index=0;
            // fall through
        case PLANES:
            d->data=d->planes[d->index] | (d->planes[d->index+1]<<8);
            d->index+=2;
            if (d->index==8) {
                d->index=0;
                d->phase=d->remaining ? NEXT_GROUP : RESULT;
            }
            break;
#endif
#if DSP3_STAGE >= 119
        case CODES:
            if (d->data && d->data<=512) {
                d->size=d->data;
                d->phase=OUTPUTS;
            } else idle(d);
            break;
        case OUTPUTS:
            if (!d->data) { idle(d); break; }
            d->remaining=d->data;
            d->field=UPDATE;
            d->symbol=d->bits=d->low=d->high=d->prefixBits=d->slot=d->span=0;
            d->status|=NEED_INPUT;
            d->phase=REFILL;
            break;
        case REFILL:
            d->high=d->low;
            d->low=d->data;
            d->bits+=16;
            // fall through
        case RESUME:
            decode(d);
            break;
#endif
#if DSP3_STAGE >= 121
        case ORIGIN: case RINGS: case SEND_CELL: case TERRAIN: case COST:
        case SEARCH_DONE: case PATHS: case SEND_PATH: case SEND_WEIGHT:
            path_step(d);
            break;
#endif
#if DSP3_STAGE >= 122
        // Inferred from transfer lengths, use of the middle product
        // bytes and the host's 128-step coordinate basis in combat.
        case ANGLE:
            d->index=d->data&127;
            d->phase=FACTOR;
            break;
        case FACTOR:
            d->x=d->data;
            d->phase=d->opcode ? ROTATE : PRODUCT;
            break;
        case PRODUCT: {
            uint32_t v=(uint32_t)d->x*d->data;
            d->data=v;
            d->y=v>>16;
            d->phase=SECOND;
            break;
        }
        case ROTATE: {
            int x=(int16_t)d->x, y=(int16_t)d->data;
            int s=wave(d->index&127), c=wave((d->index+32)&127);
            d->data=(y*c+x*s)>>8;
            d->y=(x*c-y*s)>>8;
            d->phase=SECOND;
            break;
        }
        case SECOND:
            d->data=d->y;
            d->phase=RESULT;
            break;
#endif
        case TEST:
            d->data=0;
            d->phase=RESULT;
            break;
        default: idle(d); break;
    }
}
static void sync_board(Cart *c, uint64_t now) {
    (void)now;
    Dsp3 *d=c->deviceState;
    if (!(d->status&READY) && c->snes->cartEvent==UINT64_MAX) advance(d);
}
static uint8_t transfer(Cart *c, bool write, uint8_t v) {
    Dsp3 *d=c->deviceState;
    unsigned shift=(d->status&HIGH) ? 8 : 0;
    uint8_t out=d->data>>shift;
    if (!(d->status&READY)) return out;
    if (write) d->data=(d->data & ~(255u<<shift)) | ((unsigned)v<<shift);
    if (!(d->status&BYTE_MODE)) {
        d->status^=HIGH;
        if (d->status&HIGH) return out;
    }
    if (d->phase==IDLE && d->data>=64) return out;
    // Compatibility estimate for one host-visible step.
    d->status=0;
    cart_schedule(c,c->snes->cycles+DELAY);
    return out;
}
#endif
