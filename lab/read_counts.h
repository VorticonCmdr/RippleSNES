// Untimed read path census. Never add nested DMA reads to the CPU totals.
static struct {
    uint64_t total, stream, opcodes, rom, ram, decoded;
    uint64_t six, eight, twelve, dma, refresh, event, quiet, mappedQuiet, mappedEight, joy;
} reads;

__attribute__((export_name("read_counts")))
const void *read_counts(void) { return &reads; }
void read_fetch(void) { ++reads.stream; }
void read_opcode(void) { ++reads.opcodes; }

static bool mapped, pending;
static void count_before(Snes *s, uint32_t adr, int cycles) {
    ++reads.total;
    BusPage *page = &s->cart->pages[(adr >> 13) & 2047];
    mapped = page->read != NULL;
    if (!mapped) ++reads.decoded;
    else if (page->write) ++reads.ram;
    else ++reads.rom;
    reads.six += cycles == 6;
    reads.eight += cycles == 8;
    reads.twelve += cycles == 12;
    Dma *d = s->dma;
    pending = d->dmaState || d->hdmaInitRequested || d->hdmaRunRequested;
    reads.dma += pending;
}

static void count_after(Snes *s, unsigned cycles) {
    unsigned h = s->hPos;
    bool refresh = snes_refreshDue(h, cycles);
    bool event = h + cycles > s->clockEvent;
    bool quiet = !refresh && !event && (cycles == 6 || cycles == 8);
    reads.refresh += refresh;
    reads.event += event;
    reads.quiet += quiet;
    reads.mappedQuiet += mapped && !pending && quiet;
    reads.mappedEight += mapped && !pending && quiet && cycles == 8;
    reads.joy += s->autoJoyTimer != 0;
}
