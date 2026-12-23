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

static void execute(Dsp2 *d) {
    d->index = 0;
    switch (d->op) {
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
            else finish(d); // Includes $0f, idle writes and unknown commands.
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
