#ifndef RIPPLE_DSP4_PROTOCOL_H
#define RIPPLE_DSP4_PROTOCOL_H
// One command step becomes visible after eight master clocks. This is
// a compatibility estimate. The Snes9x reference responds synchronously.
enum { DELAY = 8, MAX_PACKET = 90, MAX_RESULT = 2052 };
enum Step { COMMAND, START, DISTANCE, BRANCH, UPDATE,
            OBJECT, VEHICLE, ATTR, TERRAIN, HEADER, TILE,
            LIGHT1, LIGHT2, LIGHT3, LIGHT4 };
#if DSP4_STAGE >= 110
typedef struct { int16_t left,right,center; } Edge;
typedef struct {
    Edge edge[2];
    int16_t x,last,top,plane;
    uint16_t ptr;
} Shape;
typedef struct {
    int16_t cx,cy,left,right,top,bottom,lowest,clip,row,x,y;
    uint16_t delta,attr,large;
} View;
#endif
#if DSP4_STAGE >= 109
typedef struct {
    uint32_t x,y,dx,dy,extra;
    int16_t bottom,top,raster,camera,center,base,old_x,old_y,scroll;
    int16_t scale,ax,ay,lift,offset,drift,px,py;
    uint16_t address,lines;
} Road;
#endif
typedef struct {
    uint16_t op, step, used, length, cursor, busy;
    uint8_t input[MAX_PACKET], output[MAX_RESULT];
#if DSP4_STAGE >= 108
    uint8_t rows[32], high[32], limit, count;
#endif
#if DSP4_STAGE >= 109
    Road road;
#endif
#if DSP4_STAGE >= 110
    Shape shapes[2];
    View view;
    int16_t depth;
#endif
} Dsp4;

static int s16(uint32_t value) {
    return (int)(value & 32767) - (int)(value & 32768);
}
static unsigned word(const Dsp4 *d, unsigned i) {
    return d->input[2*i] | ((unsigned)d->input[2*i+1] << 8);
}
static int arg(const Dsp4 *d, unsigned i) { return s16(word(d,i)); }

static void emit(Dsp4 *d, uint32_t v) {
    if (d->length < MAX_RESULT) d->output[d->length++] = v;
}
static void pair(Dsp4 *d, uint32_t v) {
    emit(d,v);
    emit(d,v >> 8);
}

#if DSP4_STAGE >= 108
#include "dsp4_objects.h"
#endif

#if DSP4_STAGE >= 109
#include "dsp4_road.h"
#endif

#if DSP4_STAGE >= 110
#include "dsp4_shapes.h"
#endif

// There is only one byte stream. An output packet may be followed by a
// continuation of the current command or by the next opcode.
static int needed(unsigned op, unsigned step) {
    if (step == COMMAND) return 2;
#if DSP4_STAGE >= 109
#if DSP4_STAGE >= 111
    if (op == 13 || op == 15 || op == 16) return road_input(op,step);
#endif
    if (op == 1 || op == 7) return road_input(op,step);
#endif
#if DSP4_STAGE >= 110
    if (op == 8) return polygon_input(step);
    if (op == 9) return object_input(step);
#endif
    if (step != START) return -1;
    switch (op) {
        case 0: return 4;
#if DSP4_STAGE >= 108
        case 3: case 5: case 6: case 14: return 0;
        case 10: case 11: return 6;
        case 17: return 8;
#endif
        default: return -1;
    }
}

static unsigned execute(Dsp4 *d) {
    switch (d->op) {
#if DSP4_STAGE >= 110
        case 8: return polygon(d);
        case 9: return project_objects(d);
#endif
#if DSP4_STAGE >= 109
#if DSP4_STAGE >= 111
        case 13: case 15: case 16:
#endif
        case 1: case 7: return road_step(d);
#endif
#if DSP4_STAGE >= 108
        case 3: case 5: case 6: case 10: case 11: case 14: case 17:
            objects(d);
            break;
#endif
        case 0: {
            // Sign extend the retained 31 bits, including (-32768)^2.
            uint32_t p = (uint32_t)(arg(d,0) * arg(d,1));
            pair(d,p);
            pair(d,(p >> 16) | ((p >> 15) & 32768));
            break;
        }
    }
    return COMMAND;
}

static void state(Cart *c, StateHandler *sh) {
    // All persistent fields are fixed width and pointer-free. The
    // serialized representation targets little-endian Wasm.
    sh_handleByteArray(sh, c->deviceState, sizeof(Dsp4));
}

static void sync_board(Cart *c, uint64_t now) {
    (void)now;
    Dsp4 *d = c->deviceState;
    if (!d->busy || c->snes->cartEvent != UINT64_MAX) return;
    d->busy = 0;
    d->step = execute(d);
    if (d->step == COMMAND) d->op = 0;
    d->used = 0;
    memset(d->input,0,sizeof d->input);
}

static uint8_t status(Cart *c) {
    Dsp4 *d = c->deviceState;
    return d->busy ? 0 : 128;
}

static uint8_t take(Cart *c) {
    Dsp4 *d = c->deviceState;
    if (d->cursor >= d->length) return 255;
    uint8_t value = d->output[d->cursor++];
    if (d->cursor == d->length) {
        memset(d->output,0,d->length);
        d->cursor = d->length = 0;
    }
    return value;
}

static void put(Cart *c, uint8_t v) {
    Dsp4 *d = c->deviceState;
#if DSP4_STAGE == 112
    bool first = d->step == COMMAND && !d->used && !d->length && !d->busy;
    league_sample(first ? 3 : 1,v);
#endif
    if (d->busy) return;
    if (d->length) {
        (void)take(c);
        return;
    }
    if (d->used >= MAX_PACKET) return;
    d->input[d->used++] = v;
    if (d->step == COMMAND && d->used == 2) {
        unsigned op = word(d,0);
        d->used = 0;
        d->input[0] = d->input[1] = 0;
        if (needed(op,START) < 0) return;
        d->op = op;
        d->step = START;
    }
    if (d->used == needed(d->op,d->step)) {
        d->busy = 1;
        cart_schedule(c, c->snes->cycles + DELAY);
    }
}
#endif
