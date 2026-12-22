// G46 tests reuse the timed bus harness and trace in sa1_timing.c.
static const uint8_t waitCode[] = {0xcb, 0x80, 0xfd};

static void host_irq(Snes *s) {
    Sa1 *d = start(s, 0x200, waitCode, sizeof waitCode);
    snes_runCycles(s, 12);
    d->cpu.write(s->cart, 0x2209, 0x89);
    assert(!s->cart->irq && snes_read(s, 0x2300) == 0x89);
    snes_write(s, 0x2201, 0xa0);
    assert(s->cart->irq && s->cpu->irqWanted);
    sa1_host_signal(s->cart, 0x20); // future conversion completion
    snes_write(s, 0x2202, 0x80);
    assert(s->cpu->irqWanted && snes_read(s, 0x2300) == 0x29);
    s->inIrq = true;
    snes_write(s, 0x2202, 0x20);
    assert(!s->cart->irq && s->cpu->irqWanted);
    snes_read(s, 0x4211);
    assert(!s->cpu->irqWanted);
    d->cpu.write(s->cart, 0x2209, 0x82);
    s->inIrq = true;
    snes_read(s, 0x4211);
    assert(s->cpu->irqWanted && snes_read(s, 0x2300) == 0x82);
    snes_write(s, 0x2201, 0);
    assert(!s->cpu->irqWanted && snes_read(s, 0x2300) == 0x82);

    for (unsigned e = 0; e < 2; ++e) for (unsigned nmi = 0; nmi < 2; ++nmi) {
        unsigned a = (e ? 0xfffe : 0xffee) - 4 * nmi;
        s->cart->rom[a - 0x8000] = 0x21;
        s->cart->rom[a - 0x8000 + 1] = 0x43;
        for (unsigned i = 0; i < 4; ++i) d->cpu.write(s->cart, 0x220c + i, 0x56 + i);
        for (unsigned redirect = 0; redirect < 2; ++redirect) {
            d->cpu.write(s->cart, 0x2209, redirect ? 0x50 : 0);
            assert(snes_cpuRead(s, a) == 0x21);
            Cpu *cpu = s->cpu;
            cpu_reset(cpu, true);
            cpu->resetWanted = false;
            cpu->e = e;
            cpu->sp = 0x1ff;
            cpu->intWanted = true;
            cpu->nmiWanted = nmi;
            cpu_runOpcode(cpu);
            assert(cpu->pc == (redirect ? (nmi ? 0x5756 : 0x5958) : 0x4321));
        }
    }
    puts("PASS independent host IRQ sources, enables, messages and hardware vector selection");
}

static void private_irq(Snes *s, bool native) {
    Sa1 *d = start(s, 0x200, waitCode, sizeof waitCode);
    Cart *c = s->cart;
    d->cpu.e = !native;
    d->cpu.i = false;
    for (unsigned i = 0; i < 2; ++i) {
        unsigned a = 0x400 + 32 * i;
        snes_write(s, 0x2205 + i * 2, a);
        snes_write(s, 0x2206 + i * 2, a >> 8);
        const uint8_t handler[] = {0xa9, i ? 0x80 : 0x10, 0x8d,0x0b,0x22, 0xe6,0x40+i, 0x40};
        memcpy(d->iram + a, handler, sizeof handler);
    }
    snes_runCycles(s, 12);
    assert(d->cpu.waiting && !d->timing.next);
    snes_write(s, 0x2200, 0x97);
    assert(d->cpu.read(c, 0x2301) == 0x97 && !d->timing.next);
    d->cpu.write(c, 0x220a, 0x90);
    assert(d->timing.next == s->cycles + 2 && d->cpu.nmiWanted && d->cpu.irqWanted);
    snes_runCycles(s, 200);
    assert(d->iram[0x40] == 1 && d->iram[0x41] == 1 && d->cpu.waiting);
    assert(d->cpu.read(c, 0x2301) == 7 && !d->cpu.irqWanted);
    unsigned first = 0;
    for (unsigned i = 0; i < count; ++i) {
        if (events[i].kind == SA1_READ && (events[i].address == 0x400 || events[i].address == 0x420)) {
            first = events[i].address;
            break;
        }
    }
    assert(first == 0x400);
    snes_write(s, 0x2200, 0x10);
    snes_runCycles(s, 120);
    assert(d->iram[0x40] == 2 && d->cpu.waiting);
    snes_write(s, 0x2200, 0xc3);
    snes_runCycles(s, 16);
    assert(!d->timing.next && d->cpu.read(c, 0x2301) == 0x83);
    snes_write(s, 0x2200, 3);
    snes_runCycles(s, 120);
    assert(d->iram[0x41] == 2);
    snes_write(s, 0x2200, 0x90);
    snes_write(s, 0x2200, 0x20);
    snes_write(s, 0x2200, 0);
    snes_runCycles(s, 40);
    assert(!d->irq.flags && d->cpu.waiting && !d->cpu.nmiWanted && !d->cpu.irqWanted);
    printf("PASS %s simultaneous IRQ/NMI, NMI priority, acknowledgement, retrigger and reset\n",
           native ? "native" : "emulation");
}

static void timer(Snes *s, bool pal, bool linear) {
    s->palTiming = pal;
    Sa1 *d = start(s, 0x200, waitCode, sizeof waitCode);
    Cart *c = s->cart;
    unsigned w = linear ? 512 : 341, h = linear ? 512 : pal ? 312 : 262;
    unsigned mode = linear ? 0x80 : 0;
    snes_runCycles(s, 12);
    d->cpu.write(c, 0x2210, mode);
    d->cpu.write(c, 0x2211, 0);
    uint64_t base = s->cycles;
    d->cpu.write(c, 0x2212, 5);
    d->cpu.write(c, 0x2214, 1);
    d->cpu.write(c, 0x2210, mode | 1);
    assert(s->cartEvent == base + 20);
    snes_runCycles(s, 18);
    assert(!d->irq.flags);
    snes_runCycles(s, 2);
    assert(d->irq.flags == 0x40 && !d->timing.next);
    sa1_signal(c, 0x20, s->cycles);
    d->cpu.write(c, 0x220b, 0x40);
    assert(d->irq.flags == 0x20 && s->cartEvent == base + 4 * w + 20);
    d->cpu.write(c, 0x220b, 0x20);
    d->cpu.write(c, 0x2210, mode | 2);
    assert(s->cartEvent == base + 4 * w);
    while (s->cycles < base + 4 * w - 80) snes_runCycles(s, 2);
    assert(d->cpu.read(c, 0x2302) == (uint8_t)(w - 20));
    snes_runCycles(s, 80);
    assert(d->irq.flags == 0x40 && d->cpu.read(c, 0x2303) == 1 && !d->cpu.read(c, 0x2304));
    assert(!d->cpu.read(c, 0x2302) && d->cpu.read(c, 0x2304) == 1);
    d->cpu.write(c, 0x220b, 0x40);
    d->cpu.write(c, 0x2210, mode | 3);
    assert(s->cartEvent == base + 4 * w + 20);
    snes_runCycles(s, 20);
    assert(d->irq.flags == 0x40 && s->cartEvent == base + 4ull * w * (h + 1) + 20);
    d->cpu.write(c, 0x220b, 0x40);
    d->cpu.write(c, 0x2212, 0);
    d->cpu.write(c, 0x2214, 0);
    assert(s->cartEvent == base + 4ull * w * h);
    d->cpu.write(c, 0x220a, 0x40);
    while (s->cycles < base + 4ull * w * h) snes_runCycles(s, 2);
    assert(d->irq.flags == 0x40 && d->timing.next == base + 4ull * w * h + 2);
    assert(!d->cpu.read(c, 0x2302) && !d->cpu.read(c, 0x2304) && !d->cpu.read(c, 0x2305));
    snes_runCycles(s, 4);
    assert(!d->cpu.waiting); // I flag still set, wake without servicing
    printf("PASS %ux%u H/V/HV comparisons, counter latch, wrap and WAI wake\n", w, h);
}

static void sampling(Snes *s) {
    // LDA abs samples immediately after fetching its second operand byte.
    const uint8_t code[] = {0xad, 0, 0x30, 0xea, 0xdb};
    for (unsigned late = 0; late <= 1; ++late) {
        Sa1 *d = start(s, 0x200, code, sizeof code);
        d->cpu.i = false;
        d->cpu.write(s->cart, 0x220a, 0x80);
        snes_runCycles(s, 4 + late * 2);
        snes_write(s, 0x2200, 0x80);
        if (!late) snes_runCycles(s, 2);
        assert(d->timing.used == 3 && !d->cpu.irqWanted);
        assert(!!d->irq.irqSamples == !late);
        int size = snes_saveState(s, NULL);
        uint8_t *state = malloc(size);
        assert(state && snes_saveState(s, state) == size);
        for (unsigned pass = 0; pass < 2; ++pass) {
            if (pass) assert(snes_loadState(s, state, size));
            count = last = 0;
            snes_runCycles(s, 2);
            assert(d->cpu.intWanted == !late && d->cpu.irqWanted && d->cpu.pc == 0x203);
            if (late) {
                snes_runCycles(s, 4);
                assert(d->cpu.intWanted && d->cpu.pc == 0x204);
            }
        }
        free(state);
    }
    puts("PASS save and resume on either side of the interrupt sample");
}

static void timed_irq(Snes *s) {
    // Program both the timer and its restart inside a single quiet span.
    // Trigger during WAI, then suspend between the two IRQ vector reads.
    const uint8_t code[] = {
        0xa9,0x40,0x8d,0x0a,0x22, 0xa9,12,0x8d,0x12,0x22,
        0x9c,0x11,0x22, 0xa9,1,0x8d,0x10,0x22, 0x58,0xcb,0xdb,
    };
    Event reference[128];
    unsigned n = 0;
    for (unsigned pass = 0; pass <= 1; ++pass) {
        batch = pass;
        Sa1 *d = start(s, 0x200, code, sizeof code);
        d->iram[0x432] = 0xdb;
        snes_write(s, 0x2207, 0x32);
        snes_write(s, 0x2208, 4);
        snes_runCycles(s, 78);
        assert(d->irq.origin == 46 && d->cpu.waiting && s->cartEvent == 94);
        snes_runCycles(s, 2);
        assert(d->irq.flags == 0x40 && s->cartEvent == 96);
        snes_runCycles(s, 16);
        assert(events[count - 1].address == 0xfffe && events[count - 1].value == 0x32);
        if (!pass) {
            assert(count < 128);
            n = count;
            memcpy(reference, events, n * sizeof(Event));
        } else {
            assert(n == count);
            for (unsigned i = 0; i < n; ++i) {
                Event a = reference[i], b = events[i];
                assert(a.at == b.at && a.kind == b.kind && a.address == b.address && a.value == b.value);
            }
        }
        int size = snes_saveState(s, NULL);
        uint8_t *state = malloc(size);
        assert(state && snes_saveState(s, state) == size);
        for (unsigned restore = 0; restore < 2; ++restore) {
            if (restore) assert(snes_loadState(s, state, size));
            count = last = 0;
            snes_write(s, 0x2207, 0); // low byte must remain latched
            snes_runCycles(s, 2);
            assert(count == 1 && events[0].address == 0xffff && d->cpu.pc == 0x432);
            snes_runCycles(s, 12);
            assert(d->cpu.stopped && s->cartEvent == 94 + 1364);
        }
        free(state);
    }
    puts("PASS timed WAI, interrupt trace and save between vector reads");
}

static void check_irq(Snes *s) {
    timed_irq(s);
    sampling(s);
    host_irq(s);
    private_irq(s, false);
    private_irq(s, true);
    timer(s, false, false);
    timer(s, true, false);
    timer(s, false, true);
}
