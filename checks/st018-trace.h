// Probe-only log. Snapshot neither traces nor pointers into the host buffer.
static struct {
    uint32_t count, overflow;
    struct { uint64_t time; uint32_t address, value; } entry[65536];
} trace;
const void *st018_trace(void) { return &trace; }

static void observe(Cart *c, uint8_t bank, uint16_t a, bool write, uint8_t v,
                    unsigned before, unsigned after) {
    if (trace.count==65536) {
        trace.overflow=1;
        return;
    }
    unsigned i=trace.count++;
    trace.entry[i].time=c->snes->cycles;
    trace.entry[i].address=(unsigned)bank<<16 | a;
    trace.entry[i].value=v | (unsigned)write<<8 | before<<16 | after<<24;
}
