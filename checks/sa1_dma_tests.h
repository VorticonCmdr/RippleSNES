// Normal SA-1 DMA on the same master clock as checks/sa1_timing.c.
static void launch(Cart *c, unsigned control, unsigned from, unsigned to, unsigned bytes) {
    Sa1 *d = c->deviceState;
    d->cpu.write(c, 0x2230, control);
    put16(c, 0x2232, from);
    d->cpu.write(c, 0x2234, from >> 16);
    put16(c, 0x2238, bytes);
    d->cpu.write(c, 0x2235, to);
    assert(!d->dma.next);
    d->cpu.write(c, 0x2236, to >> 8);
    if (control & 4) {
        assert(!d->dma.next);
        d->cpu.write(c, 0x2237, to >> 16);
    }
}

static void transfer_rules(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    static const unsigned invalid[] = {0, 4, 0x82, 0x83, 0x85, 0x87, 0xa0};
    for (unsigned i = 0; i < sizeof invalid / sizeof *invalid; ++i) {
        launch(c, invalid[i], 0xc18000, 0, 4);
        assert(!d->dma.next);
    }
    launch(c, 0x80, 0xc18000, 0, 0);
    assert(!d->dma.next && !d->irq.flags);
    // Only the private CPU can set DCNT/DTC or trigger a normal transfer.
    snes_write(s, 0x2230, 0x84);
    snes_write(s, 0x2238, 1);
    assert(d->dma.control == 0x80 && !d->dma.count);
    put16(c, 0x2238, 1);
    snes_write(s, 0x2236, 3);
    assert(!d->dma.next);
    d->cpu.write(c, 0x2237, 0);
    assert(!d->dma.next);
    d->cpu.write(c, 0x2236, 3);
    assert(d->dma.next == s->cycles + 2);
    snes_runCycles(s, 2);
    assert(!d->dma.next && d->irq.flags == 0x20);
    d->cpu.write(c, 0x220b, 0x20);

    // Independent ROM banks, I-RAM wrap, CIWP checked for each page.
    snes_write(s, 0x2220, 2);
    snes_write(s, 0x2221, 0);
    c->rom[0x2ffffe] = 0x31;
    c->rom[0x2fffff] = 0x32;
    c->rom[0] = 0x33;
    c->rom[1] = 0x34;
    d->ciwp = 0x80;
    launch(c, 0x80, 0xcffffe, 0x1ffe, 4);
    snes_runCycles(s, 2);
    assert(d->iram[0x7fe] == 0x31 && !d->iram[0x7ff] && d->dma.remaining == 3);
    snes_runCycles(s, 4);
    assert(d->iram[0x7ff] == 0x32 && !d->iram[0] && !d->irq.flags);
    snes_runCycles(s, 2);
    assert(!d->iram[1] && d->irq.flags == 0x20);
    d->cpu.write(c, 0x220b, 0x20);
    d->ciwp = 255;
    launch(c, 0x80, 0xcffffe, 0x7fe, 4);
    snes_runCycles(s, 8);
    assert(d->iram[0] == 0x33 && d->iram[1] == 0x34);

    // BW-RAM offsets bypass bitmap mapping. Protection is physical.
    d->cpu.write(c, 0x2225, 0xff);
    d->cpu.write(c, 0x223f, 0x80);
    snes_write(s, 0x2228, 0);
    launch(c, 0x86, 0x37fe, 0x400fe, 4);
    snes_runCycles(s, 16);
    assert(!c->ram[254] && !c->ram[255] && c->ram[256] == 0x33 && c->ram[257] == 0x34);
    d->cbwe = 0x80;
    launch(c, 0x84, 0xcffffe, 0x3fffe, 4);
    snes_runCycles(s, 16);
    assert(c->ram[0x3fffe] == 0x31 && c->ram[0x3ffff] == 0x32 && c->ram[0] == 0x33 && c->ram[1] == 0x34);
    launch(c, 0x81, 0x7fffe, 0x3fe, 4);
    snes_runCycles(s, 16);
    for (unsigned i = 0; i < 4; ++i) assert(d->iram[0x3fe + i] == 0x31 + i);
    puts("PASS all normal DMA routes, invalid devices, trigger ownership, mirrors and protection");
}

static void transfer_length(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    d->cbwe = 0x80;
    for (unsigned i = 0; i < 65536; ++i) c->rom[0x10000 + i] = 31 + 73 * i;
    launch(c, 0xc4, 0xc10000, 0, 65535);
    uint64_t startAt = s->cycles;
    while (d->dma.next) {
        snes_runCycles(s, 2);
        unsigned copied = (s->cycles - startAt) / 4;
        assert(d->dma.remaining == 65535 - copied);
        assert(!!d->irq.flags == (copied == 65535));
    }
    assert(s->cycles - startAt == 65535 * 4);
    assert(!memcmp(c->ram, c->rom + 0x10000, 65535) && !c->ram[65535]);
    puts("PASS 65,535 bytes without length truncation, completion only after the final write");
}

static void transfer_restore(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    c->ram[0] = 0x51;
    c->ram[1] = 0x32;
    d->cpu.write(c, 0x220a, 0x20);
    launch(c, 0xc1, 0, 0x104, 2);
    snes_runCycles(s, 2);
    assert(d->dma.half && d->dma.remaining == 2 && !d->iram[0x104]);
    int size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    for (unsigned pass = 0; pass < 2; ++pass) {
        if (pass) assert(snes_loadState(s, state, size));
        count = last = 0;
        snes_write(s, 0x400000, 0xe7);
        snes_write(s, 0x400001, 0x4c);
        snes_write(s, 0x2235, 0xff); // edit parameters, keep active cursors
        snes_runCycles(s, 2);
        assert(d->iram[0x104] == 0x51 && !d->iram[0x105] && !d->irq.flags);
        snes_runCycles(s, 4);
        assert(d->iram[0x105] == 0x4c && d->cpu.irqWanted && d->cpu.waiting);
        snes_runCycles(s, 4);
        assert(!d->cpu.waiting);
        d->cpu.write(c, 0x220b, 0x20);
        assert(!d->cpu.irqWanted);
    }
    free(state);
    launch(c, 0xc1, 0, 0x110, 4);
    snes_runCycles(s, 6);
    d->cpu.write(c, 0x2230, 0);
    snes_runCycles(s, 16);
    assert(d->iram[0x110] == 0xe7 && !d->iram[0x111] && !d->dma.next && !d->irq.flags);
    launch(c, 0xc1, 0, 0x140, 4);
    snes_runCycles(s, 2);
    snes_write(s, 0x2200, 0x20);
    snes_runCycles(s, 16);
    assert(!d->dma.next && !d->iram[0x140] && !d->irq.flags);
    puts("PASS DMA restore between read and write, IRQ wake, cancellation and reset");
}

static void transfer_priority(Snes *s) {
    Cart *c = s->cart;
    uint8_t stream[512];
    memset(stream, 0xa9, sizeof stream);
    Sa1 *d = start(s, 0x200, stream, sizeof stream);
    launch(c, 0xc1, 0, 0, 8);
    snes_runCycles(s, 32);
    assert(!d->dma.next && count == 7);
    snes_runCycles(s, 2);
    assert(count == 8);
    start(s, 0x200, stream, sizeof stream);
    launch(c, 0x81, 0, 0, 8);
    snes_runCycles(s, 32);
    // CPU fetches one I-RAM byte every slot. DMA can latch the first
    // BW-RAM byte but cannot write until the CPU relinquishes I-RAM.
    assert(count == 23 && d->dma.half && d->dma.remaining == 8);
    snes_write(s, 0x2200, 0x40);
    snes_runCycles(s, 30);
    assert(!d->dma.next && count == 23);
    start(s, 0x9000, stream, sizeof stream);
    launch(c, 0x81, 0, 0, 8);
    snes_runCycles(s, 32);
    assert(!d->dma.next && count == 23);
    start(s, 0x200, stream, sizeof stream);
    launch(c, 0x80, 0xc10000, 0, 8);
    snes_runCycles(s, 16);
    assert(!d->dma.next && count == 7);
    puts("PASS ROM stalls, DMA priority and simultaneous or conflicting RAM accesses");
}

static void transfer_host(Snes *s) {
    for (unsigned mode = 0; mode < 3; ++mode) {
        Sa1 *d = math_setup(s);
        d->iram[0] = 2;
        d->iram[1] = 0x9b;
        snes_write(s, 0x4300, 0);
        snes_write(s, 0x4301, mode == 1 ? 0 : 0x80);
        snes_write(s, 0x4302, 0);
        snes_write(s, 0x4303, mode == 1 ? 0 : 0x30);
        snes_write(s, 0x4304, mode == 1 ? 0x7e : 0);
        snes_write(s, 0x4305, 8);
        snes_write(s, 0x4306, 0);
        launch(s->cart, 0x80, 0xc10000, 0x400, 200);
        uint64_t startAt = s->cycles;
        if (mode == 2) {
            snes_write(s, 0x420c, 1);
            s->dma->hdmaInitRequested = true;
            snes_cpuIdle(s, false);
            s->dma->hdmaRunRequested = true;
            snes_cpuIdle(s, false);
            assert(s->ram[0] == 0x9b);
        } else {
            snes_write(s, 0x420b, 1);
            snes_cpuIdle(s, false);
            snes_cpuIdle(s, false);
            if (!mode) assert(s->ram[0] == 2 && s->ram[1] == 0x9b);
        }
        unsigned slots = (s->cycles - startAt) / 2;
        unsigned reserved = mode == 2 ? 3 * 4 : 8 * 4;
        assert(d->dma.remaining == 200 - slots + reserved);
    }
    puts("PASS host DMA and HDMA preempt cartridge DMA on each data or table byte");
}

static void check_dma(Snes *s) {
    for (unsigned i = 0; i < 2; ++i) {
        batch = i;
        transfer_rules(s);
        transfer_restore(s);
        transfer_priority(s);
        transfer_host(s);
    }
    transfer_length(s);
}
