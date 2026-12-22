// Re-run just the divergent frame at CPU-call granularity. Mirror the two
// stopping conditions of snes_runFrame. No changes to the execution path of
// the reference check or benchmark. The end-of-frame audio pull is outside
// this trace. One row can also represent an interrupt or a WAI idle.
enum { MAX_STEPS = 100000, COLUMNS = 12 };
static uint32_t (*steps)[COLUMNS];
uint32_t *trace_data(void) { return steps[0]; }

unsigned trace_frame(unsigned p1, unsigned p2) {
    if (!steps) steps = malloc(MAX_STEPS * sizeof *steps);
    console->input1->currentState = p1 & 0xfff;
    console->input2->currentState = p2 & 0xfff;
    Cpu *cpu = console->cpu;
    unsigned n = 0;
    bool leaving = console->inVblank;
    uint32_t frame = console->frames;
    while (leaving || (!console->inVblank && console->frames == frame)) {
        if (n == MAX_STEPS) break;
        unsigned address = cpu->pc | (cpu->k << 16);
        cpu_runOpcode(cpu);
        uint32_t *row = steps[n++];
        row[0] = address;
        row[1] = cpu->pc | (cpu->k << 16);
        row[2] = console->cycles;
        row[3] = cpu->a | ((uint32_t)cpu->sp << 16);
        row[4] = cpu->x | ((uint32_t)cpu->y << 16);
        row[5] = console->openBus;
        row[6] = console->hPos | (console->vPos << 16);
        row[7] = console->ppu->mode | (console->ppu->brightness << 8);
        row[8] = cpu->irqWanted | (cpu->nmiWanted << 1) | (cpu->intWanted << 2) |
                 (cpu->waiting << 3) | (cpu->mf << 4) | (cpu->xf << 5);
        row[9] = console->dma->dmaState | (console->dma->hdmaRunRequested << 8) |
                 (console->dma->hdmaInitRequested << 9);
        row[10] = console->apu->cycles;
        row[11] = cpu->c | (cpu->z << 1) | (cpu->i << 2) | (cpu->d << 3) |
                  (cpu->v << 6) | (cpu->n << 7) | (cpu->e << 8);
        if (leaving && !console->inVblank) {
            leaving = false;
            frame = console->frames;
        }
    }
    return n;
}
