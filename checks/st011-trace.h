// Fixed-capacity probe only. Timestamps are console master clocks.
static struct {
    uint32_t count, overflow;
    struct { uint64_t time; uint32_t address, value; } entry[65536];
} trace;

const void *st011_trace(void) { return &trace; }

static void observe(Cart *c, uint8_t bank, uint16_t a, bool write, uint8_t v) {
    if (trace.count == 65536) {
        trace.overflow = 1;
        return;
    }
    unsigned i = trace.count++;
    trace.entry[i].time = c->snes->cycles;
    trace.entry[i].address = (unsigned)bank << 16 | a;
    trace.entry[i].value = (unsigned)write << 8 | v;
}
