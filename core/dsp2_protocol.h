// Included by dsp2.c. The host sees a byte register shared by every
// data mirror. Length fields stay separate from the packed pixel data.
enum { COMMAND, LENGTH, INPUT, OUTPUT };
enum { TURNAROUND = 8, MAX_INPUT = 510, MAX_OUTPUT = 255 };
typedef struct {
    uint8_t phase, op, color, latch, first, second;
    uint16_t index;
    uint8_t input[MAX_INPUT], output[MAX_OUTPUT];
} Dsp2;

static void reset(Cart *c) {
    *(Dsp2 *)c->deviceState = (Dsp2){.latch=0x80};
}

static void state(Cart *c, StateHandler *sh) {
    Dsp2 *d = c->deviceState;
    sh_handleBytes(sh,&d->phase,&d->op,&d->color,&d->latch,&d->first,&d->second,NULL);
    sh_handleWords(sh,&d->index,NULL);
    sh_handleByteArray(sh,d->input,MAX_INPUT);
    sh_handleByteArray(sh,d->output,MAX_OUTPUT);
}

// The scheduler retires cartEvent. No IRQ or background work is required.
static void sync_board(Cart *c, uint64_t now) { (void)c; (void)now; }
static uint8_t status(const Cart *c) { return c->snes->cartEvent == UINT64_MAX ? 0x84 : 4; }

static unsigned lengths(unsigned op) {
    return op == 13 ? 2 : op == 5 || op == 6;
}

static unsigned inputs(const Dsp2 *d) {
    switch (d->op) {
        case 1: return 32;
        case 3: return 1;
        case 5: return d->first * 2;
        case 6: return d->first;
        case 9: return 4;
        case 13: return (d->first + 1) / 2;
        default: return 0;
    }
}

static unsigned outputs(const Dsp2 *d) {
    switch (d->op) {
        case 1: return 32;
        case 5: case 6: return d->first;
        case 9: return 4;
        case 13: return d->second;
        default: return 0;
    }
}

static void finish(Dsp2 *d) {
    d->phase = COMMAND;
    d->op = d->first = d->second = d->index = 0;
    d->latch = 0x80;
}

#if DSP2 >= 85
static void tile(const uint8_t *src, uint8_t *dst) {
    // One 8x8, 4 bpp SNES tile. The first pixel is the high nibble.
    for (unsigned row=0; row<8; ++row) {
        for (unsigned plane=0; plane<4; ++plane) {
            unsigned bits=0;
            for (unsigned col=0; col<8; ++col) {
                unsigned shift=plane + (col&1 ? 0 : 4);
                bits = (bits<<1) | ((src[row*4+col/2]>>shift)&1);
            }
            dst[16*(plane/2) + row*2 + (plane&1)] = bits;
        }
    }
}

static void overlay(Dsp2 *d) {
    unsigned n=d->first;
    for (unsigned i=0; i<n; ++i) {
        uint8_t fg=d->input[n+i], bg=d->input[i];
        unsigned mask = ((fg>>4)==d->color ? 0xf0 : 0) | ((fg&15)==d->color ? 15 : 0);
        d->output[i] = (bg&mask) | (fg&~mask);
    }
}
#endif

#if DSP2 >= 86
// $0D measures input in pixels and output in bytes. Use the fixed-point
// sampling convention described in G86. Never read a previous payload.
static void scale(Dsp2 *d) {
    unsigned src = d->first, dst = 2u*d->second;
    uint32_t step = src <= d->second ? 65536u : (src << 17) / (dst+1);
    uint32_t pos = 0;
    for (unsigned i=0; i<dst; i++, pos+=step) {
        unsigned x=pos >> 16;
        unsigned pixel = x < src ? (d->input[x/2] >> (x&1 ? 0 : 4)) & 15 : 0;
        if (i&1) d->output[i/2] |= pixel;
        else d->output[i/2] = pixel << 4;
    }
}

static void multiply(Dsp2 *d) {
    uint32_t a = d->input[0] + 256u*d->input[1];
    uint32_t b = d->input[2] + 256u*d->input[3];
    for (unsigned i=0; i<4; ++i) d->output[i] = (a*b) >> (8*i);
}
#endif

static void execute(Dsp2 *d) {
    d->index = 0;
    switch (d->op) {
#if DSP2 >= 85
        case 1:
            tile(d->input,d->output);
            d->phase=OUTPUT;
            return;
        case 5:
            overlay(d);
            d->phase=OUTPUT;
            return;
        case 6:
            for (unsigned i=0; i<d->first; ++i) {
                unsigned v=d->input[d->first-1-i];
                d->output[i]=(v>>4) | (v<<4);
            }
            d->phase=OUTPUT;
            return;
#endif
#if DSP2 >= 86
        case 9:
            multiply(d);
            d->phase=OUTPUT;
            return;
        case 13:
            scale(d);
            d->phase=OUTPUT;
            return;
#endif
        case 3: d->color = d->input[0] & 15; break;
    }
    finish(d);
}

static uint8_t take(Cart *c) {
    Dsp2 *d = c->deviceState;
    if (status(c) == 4 || d->phase != OUTPUT) return d->latch;
    uint8_t result = d->latch = d->output[d->index++];
    if (d->index == outputs(d)) finish(d);
    cart_schedule(c,c->snes->cycles + TURNAROUND);
    return result;
}

static void put(Cart *c, uint8_t v) {
    Dsp2 *d = c->deviceState;
    if (status(c) == 4) return;
    cart_schedule(c,c->snes->cycles + TURNAROUND);
    // A write replaces unread results. Inside a payload all bytes are data.
    if (d->phase == OUTPUT) finish(d);
    d->latch = v;
    switch (d->phase) {
        case COMMAND:
            d->op = v;
            if (lengths(v)) d->phase = LENGTH;
            else if (inputs(d)) d->phase = INPUT;
            // $07/$08 remain unsupported. Like $0F, they consume no
            // parameters in the reference command parser.
            else finish(d);
            break;
        case LENGTH:
            if (d->index++) d->second = v;
            else d->first = v;
            if (d->index == lengths(d->op)) {
                d->index = 0;
                if (inputs(d) && outputs(d)) d->phase = INPUT;
                else finish(d);
            }
            break;
        case INPUT:
            d->input[d->index++] = v;
            if (d->index == inputs(d)) execute(d);
            break;
    }
}

#if DSP2 >= 88
#include <string.h>

// The serialized index is independent of host padding. Validate the
// detached record before loading anything into the running machine.
bool dsp2_valid_state(const uint8_t *data, unsigned length) {
    enum { CYCLES=74, RECORD=8+MAX_INPUT+MAX_OUTPUT };
    if (length<CYCLES+8+9+RECORD) return false;
    const uint8_t *r=data+length-RECORD;
    uint64_t now, event;
    memcpy(&now,data+CYCLES,8);
    memcpy(&event,r-9,8);
    if (r[-1] || (now&1) || now>UINT64_MAX-TURNAROUND) return false;
    if (event!=UINT64_MAX && ((event&1) || event<=now || event-now>TURNAROUND)) return false;
    Dsp2 d={.phase=r[0],.op=r[1],.color=r[2],.latch=r[3],.first=r[4],.second=r[5],
            .index=r[6]+256u*r[7]};
    unsigned n=lengths(d.op);
    if (d.color>15 || (!n && d.first) || (n<2 && d.second)) return false;
    switch (d.phase) {
        case COMMAND:
            return !d.op && !d.index && d.latch==0x80;
        case LENGTH:
            if (d.index>=n || d.second) return false;
            return d.index ? d.latch==d.first : !d.first && d.latch==d.op;
        case INPUT:
            if (d.index>=inputs(&d) || (n==2 && !d.second)) return false;
            return d.latch==(d.index ? r[7+d.index] : n==2 ? d.second : n ? d.first : d.op);
        case OUTPUT:
            if (!inputs(&d) || d.index>=outputs(&d)) return false;
            return d.latch==r[7+(d.index ? MAX_INPUT+d.index : inputs(&d))];
        default: return false;
    }
}
#endif
