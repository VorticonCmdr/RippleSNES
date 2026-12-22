// G49 native fixtures. Construct each expected tile one pixel at a time.
static unsigned pixel(unsigned tile, unsigned y, unsigned x) {
    return (0x51 + 83 * tile + 39 * y + x * 71 + x * y * 3) & 255;
}

static void bitmap(Cart *c, uint8_t *expected, unsigned source, unsigned depth, unsigned columns) {
    for (unsigned y = 0; y < 16; ++y) {
        for (unsigned x = 0; x < columns * 8; ++x) {
            unsigned tile = (y / 8) * columns + x / 8;
            unsigned color = pixel(tile, y % 8, x % 8) & ((1u << depth) - 1);
            unsigned bit = (y * 8 * columns + x) * depth;
            c->ram[(source + bit / 8) & (c->ramSize - 1)] |= color << (bit % 8);
            for (unsigned b = 0; b < depth; ++b) {
                unsigned out = tile * 8 * depth + (b & ~1u) * 8 + (y % 8) * 2 + b % 2;
                if (color & (1u << b)) expected[out] |= 0x80 >> (x % 8);
            }
        }
    }
}

static void host_copy(Snes *s, unsigned from, unsigned size, bool vram) {
    snes_write(s, 0x4300, vram ? 1 : 0);
    snes_write(s, 0x4301, vram ? 0x18 : 0x80);
    snes_write(s, 0x4302, from);
    snes_write(s, 0x4303, from >> 8);
    snes_write(s, 0x4304, from >> 16);
    snes_write(s, 0x4305, size);
    snes_write(s, 0x4306, size >> 8);
    snes_write(s, 0x420b, 1);
    snes_cpuIdle(s, false);
    snes_cpuIdle(s, false);
}

static void configure_auto(Snes *s, unsigned mode, unsigned source) {
    snes_write(s, 0x2232, source);
    snes_write(s, 0x2233, source >> 8);
    snes_write(s, 0x2234, source >> 16);
    snes_write(s, 0x2231, mode);
    snes_write(s, 0x2235, 0);
    snes_write(s, 0x2236, 4);
}

static void automatic_tiles(Snes *s, unsigned format, unsigned size) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    unsigned depth = 8 >> format, bytes = depth * 8, cols = 1u << size;
    unsigned row = bytes * cols, source = c->ramSize - row;
    uint8_t expected[4096] = {0};
    bitmap(c, expected, source, depth, cols);
    d->cpu.write(c, 0x2230, size & 1 ? 0x30 : 0xb0);
    snes_write(s, 0x2201, 0xa0);
    configure_auto(s, format | (size << 2), source);
    snes_runCycles(s, 6 * bytes - 2);
    assert(!c->irq && !d->chars.ready && !d->irq.flags);
    snes_runCycles(s, 2);
    assert(c->irq && d->chars.ready == 1 && snes_read(s, 0x2300) == 0x20);
    assert(!memcmp(d->iram + 0x400, expected, bytes));
    // A normal CPU read and a transfer from an unrelated page must not
    // consume the ready buffer. The standard mailbox IRQ is independent.
    assert(snes_read(s, 0x400000 + source) == c->ram[source]);
    host_copy(s, 0x401000, 1, false);
    assert(!d->chars.consumed);
    d->cpu.write(c, 0x2209, 0x85);
    snes_write(s, 0x2202, 0x20);
    assert(c->irq && snes_read(s, 0x2300) == 0x85);
    snes_write(s, 0x2202, 0x80);
    assert(!c->irq);
    snes_write(s, 0x2115, 0x80);
    snes_write(s, 0x2116, 0);
    snes_write(s, 0x2117, 0);
    host_copy(s, 0x400000 + source, row, true);
    assert(d->chars.consumed == row && !c->irq);
    host_copy(s, 0x400000, row, true);
    assert(d->chars.consumed == 2 * row && !c->irq);
    assert(!memcmp(s->ppu->vram, expected, 2 * row));
    snes_write(s, 0x2231, 0x80);
    assert(!d->chars.next && !d->chars.automatic);
    assert(!d->irq.flags && !c->irq);
}

static void manual_tiles(Snes *s, unsigned format) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    unsigned depth = 8 >> format, bytes = depth * 8;
    uint8_t expected[256] = {0};
    bitmap(c, expected, 0, depth, 2);
    d->cpu.write(c, 0x2230, 0xa0);
    d->cpu.write(c, 0x2231, 0x1c | format); // width ignored for type 2
    put16(c, 0x2235, 0x400);
    for (unsigned tile = 0; tile < 4; ++tile) {
        for (unsigned row = 0; row < 8; ++row) {
            for (unsigned i = 0; i < 8; ++i) {
                d->cpu.write(c, 0x2240 + (row & 1) * 8 + i, pixel(tile, row, i));
                assert(!!d->chars.next == (i == 7));
            }
            snes_runCycles(s, 2 * depth);
            assert(!d->chars.next && !d->irq.flags && !d->irq.host);
        }
        unsigned buffer = 0x400 + (tile & 1) * bytes;
        assert(!memcmp(d->iram + buffer, expected + bytes * tile, bytes));
        host_copy(s, 0x3000 + buffer, bytes, false);
        assert(!memcmp(s->ram + bytes * tile, expected + bytes * tile, bytes));
    }
}

static void char_restore(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    uint8_t expected[256] = {0};
    bitmap(c, expected, 0, 8, 2);
    d->cpu.write(c, 0x2230, 0xb0);
    configure_auto(s, 4, 0);
    snes_runCycles(s, 54);
    assert(d->chars.phase == 3 && d->chars.row == 1);
    int size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    for (unsigned pass = 0; pass <= 1; ++pass) {
        if (pass) assert(snes_loadState(s, state, size));
        snes_runCycles(s, 800);
        assert(d->chars.ready == 3 && !d->chars.next);
        assert(!memcmp(d->iram + 0x400, expected, 128));
        host_copy(s, 0x400000, 99, false);
        assert(!memcmp(s->ram, expected, 99));
    }
    assert(snes_saveState(s, state) == size);
    for (unsigned pass = 0; pass <= 1; ++pass) {
        if (pass) assert(snes_loadState(s, state, size));
        assert(d->chars.consumed == 99);
        host_copy(s, 0x400063, 157, false);
        assert(!memcmp(s->ram, expected, 256));
    }
    free(state);
    puts("PASS restore inside a packed row and between partial host transfers");
}

static void char_cancel(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    memset(c->ram, 255, 512);
    d->cpu.write(c, 0x2230, 0xb0);
    configure_auto(s, 3, 0);
    assert(!d->chars.next);
    configure_auto(s, 24, 0);
    assert(!d->chars.next);
    configure_auto(s, 0, 0);
    snes_runCycles(s, 36);
    assert(d->iram[0x400] == 255 && !d->iram[0x410]);
    snes_write(s, 0x2231, 0x80);
    snes_runCycles(s, 450);
    assert(!d->chars.next && !d->irq.host && !d->iram[0x410]);
    d->cpu.write(c, 0x2230, 0xa0);
    put16(c, 0x2235, 0x500);
    for (unsigned i = 0; i < 8; ++i) d->cpu.write(c, 0x2240 + i, 255);
    snes_runCycles(s, 2);
    assert(d->iram[0x500] == 255 && !d->iram[0x501]);
    d->cpu.write(c, 0x2230, 0);
    snes_runCycles(s, 30);
    assert(!d->chars.next && !d->iram[0x501]);
    puts("PASS reserved modes and cancellation between plane bytes in both engines");
}

static void check_chars(Snes *s) {
    for (unsigned run = 0; run <= 1; ++run) {
        batch = run;
        for (unsigned format = 0; format < 3; ++format) {
            for (unsigned size = 0; size < 6; ++size) automatic_tiles(s, format, size);
            manual_tiles(s, format);
        }
        puts("PASS CC1 and CC2, all depths and strides, buffer reuse, IRQ order and host DMA");
        char_restore(s);
        char_cancel(s);
    }
}
