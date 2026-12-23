#ifndef RIPPLE_DSP3_PROTOCOL_H
#define RIPPLE_DSP3_PROTOCOL_H

// The low and high byte share one register, even when direction
// changes between accesses. A complete transfer advances the command.
enum { READY=128, BYTE_MODE=4, HIGH=16, NEED_INPUT=64, DELAY=8 };
enum Phase { IDLE, RESULT, TEST };
typedef struct {
    uint16_t data, status, phase, opcode;
} Dsp3;

static void idle(Dsp3 *d) {
    d->phase=IDLE;
    d->opcode=0;
    d->data=0x80;
    d->status=READY|BYTE_MODE;
}
static void advance(Dsp3 *d) {
    d->status=READY;
    switch (d->phase) {
        case IDLE:
            d->opcode=d->data;
            switch (d->opcode) {
                case 0x0f: d->phase=TEST; break;
                default:
                    d->opcode=0;
                    d->status|=BYTE_MODE;
                    break;
            }
            break;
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
