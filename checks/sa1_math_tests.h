// G47. Direct private bus accesses isolate register timing from opcode waits.
static Sa1 *math_setup(Snes *s) {
    Sa1 *d = start(s, 0x200, waitCode, sizeof waitCode);
    snes_runCycles(s, 12);
    assert(d->cpu.waiting && s->cartEvent == UINT64_MAX);
    return d;
}

static void put16(Cart *c, unsigned reg, uint16_t value) {
    Sa1 *d = c->deviceState;
    d->cpu.write(c, reg, value);
    d->cpu.write(c, reg + 1, value >> 8);
}

static uint64_t result(Cart *c) {
    Sa1 *d = c->deviceState;
    uint64_t value = 0;
    for (unsigned i = 0; i < 5; ++i) value |= (uint64_t)d->cpu.read(c, 0x2306 + i) << (8 * i);
    return value;
}

static void arithmetic(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    // Hand-computed products and published SnesLab division observations.
    const struct { unsigned mode, a, b; uint64_t value; } vectors[] = {
        {0,0x8000,0x8000,0x40000000}, {0,0x8000,0x7fff,0xffc0008000},
        {0,0xffff,0x7fff,0xffffff8001}, {0,0x7fff,0x7fff,0x3fff0001},
        {1,0x8000,0x8000,0xffff}, {1,0x8000,0x492a,0x36d6ffff},
        {1,0x8000,0x0101,0x0081ff81}, {1,0x53fe,0x37,0x00340186},
        {1,0x87f8,0xfffb,0x78080000}, {1,0x87f8,0,0x78080001},
        {1,0x8000,0,0x80000001}, {1,0x7fff,0,0x7fffffff},
        {1,0,0,0x0000ffff}, {1,0xffff,1,0xffff},
    };
    uint64_t previous = 0;
    for (unsigned i = 0; i < sizeof vectors / sizeof *vectors; ++i) {
        d->cpu.write(c, 0x2250, vectors[i].mode);
        put16(c, 0x2251, vectors[i].a);
        d->cpu.write(c, 0x2253, vectors[i].b);
        assert(s->cartEvent == UINT64_MAX);
        d->cpu.write(c, 0x2254, vectors[i].b >> 8);
        assert(s->cartEvent == s->cycles + 10);
        snes_runCycles(s, 8);
        assert(result(c) == previous);
        snes_runCycles(s, 2);
        previous = vectors[i].value;
        assert(result(c) == previous && !d->cpu.read(c, 0x230b));
        assert(s->cartEvent == UINT64_MAX);
    }
    // A division consumes both operands. Multiplication retains only A.
    d->cpu.write(c, 0x2250, 0);
    put16(c, 0x2253, 5);
    snes_runCycles(s, 10);
    assert(!result(c));
    put16(c, 0x2251, 7);
    put16(c, 0x2253, 9);
    snes_runCycles(s, 10);
    assert(result(c) == 63);
    d->cpu.write(c, 0x2254, 1);
    snes_runCycles(s, 10);
    assert(result(c) == 7 * 256);
    // A replacement trigger supersedes the older pending operation.
    put16(c, 0x2253, 3);
    snes_runCycles(s, 6);
    put16(c, 0x2253, 4);
    snes_runCycles(s, 4);
    assert(result(c) == 7 * 256);
    snes_runCycles(s, 6);
    assert(result(c) == 28);
    puts("PASS signed products, division vectors, operand lifetime and five-slot publication");
}

static void accumulate(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    for (unsigned mode = 2; mode <= 3; ++mode) {
        d->cpu.write(c, 0x2250, mode);
        assert(!result(c) && !d->cpu.read(c, 0x230b));
        put16(c, 0x2251, 0x8000);
        for (unsigned i = 1; i <= 1024; ++i) {
            put16(c, 0x2253, 0x8000);
            assert(s->cartEvent == s->cycles + 12);
            snes_runCycles(s, 12);
            assert(result(c) == ((uint64_t)(i % 1024) << 30));
            assert(d->cpu.read(c, 0x230b) == (i == 512 ? 128 : 0));
            if (i == 512) {
                put16(c, 0x2251, 1);
                put16(c, 0x2253, 0xffff);
                snes_runCycles(s, 12);
                assert(result(c) == 0x7fffffffff && d->cpu.read(c, 0x230b) == 128);
                put16(c, 0x2253, 1);
                snes_runCycles(s, 12);
                assert(result(c) == 0x8000000000 && d->cpu.read(c, 0x230b) == 128);
                put16(c, 0x2251, 0x8000);
            }
        }
    }
    puts("PASS both accumulation modes, signed overflow in both directions and 40-bit wrap");
}

static unsigned bit_word(const uint8_t *input, unsigned position) {
    unsigned out = 0;
    for (unsigned i = 0; i < 16; ++i, ++position)
        out |= ((input[position / 8] >> (position % 8)) & 1) << i;
    return out;
}

static void bitstream(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    uint8_t input[80];
    for (unsigned i = 0; i < sizeof input; ++i) input[i] = 73 * i + 0x96;
    // CF:FFFF -> D0:0000 crosses two independently remapped Super MMC slots.
    snes_write(s, 0x2220, 2);
    snes_write(s, 0x2221, 0);
    memcpy(c->rom + 0x2ffffd, input, 3);
    memcpy(c->rom, input + 3, sizeof input - 3);
    for (unsigned automatic = 0; automatic <= 1; ++automatic) {
        for (unsigned width = 1; width <= 16; ++width) {
            d->cpu.write(c, 0x2258, (automatic << 7) | (width & 15));
            put16(c, 0x2259, 0xfffd);
            d->cpu.write(c, 0x225b, 0xcf);
            for (unsigned i = 0; i < 32; ++i) {
                snes_runCycles(s, 4);
                unsigned expected = bit_word(input, width * i);
                assert(d->cpu.read(c, 0x230c) == (expected & 255));
                assert(d->cpu.read(c, 0x230c) == (expected & 255));
                assert(!d->math.ready);
                assert(d->cpu.read(c, 0x230d) == expected >> 8);
                if (!automatic) {
                    assert(d->cpu.read(c, 0x230d) == expected >> 8 && !d->math.ready);
                    d->cpu.write(c, 0x2258, width & 15);
                }
                assert(d->math.ready == s->cycles + 4);
            }
        }
    }
    // Half-bank map, staged address writes and wrapping past FF:FFFF.
    snes_write(s, 0x2220, 0x82);
    c->rom[0x200123] = 0x39;
    c->rom[0x200124] = 0x25;
    d->cpu.write(c, 0x2258, 0);
    put16(c, 0x2259, 0x8123);
    d->cpu.write(c, 0x225b, 0);
    snes_runCycles(s, 4);
    put16(c, 0x2259, 0xffff);
    snes_runCycles(s, 4);
    assert(d->math.window == 0x2539);
    c->rom[0x3fffff] = 0x58;
    d->cpu.write(c, 0x225b, 0xff);
    snes_runCycles(s, 4);
    assert(d->math.window == 0xff58);
    d->cpu.write(c, 0x2258, 0);
    snes_runCycles(s, 4);
    assert(d->math.cursor == 8 && d->math.window == 0xffff);
    puts("PASS 1,024 bit windows, both modes, all lengths, mapping, bank carry and wrap");
}

static void math_restore(Snes *s) {
    Cart *c = s->cart;
    Sa1 *d = math_setup(s);
    c->rom[0x201] = 0x5b;
    c->rom[0x202] = 0x63;
    d->cpu.write(c, 0x2250, 2);
    put16(c, 0x2251, 3);
    put16(c, 0x2253, 11);
    snes_runCycles(s, 8);
    put16(c, 0x2259, 0x201);
    d->cpu.write(c, 0x225b, 0xc0);
    snes_runCycles(s, 2);
    assert(!result(c) && !d->cpu.read(c, 0x230c));
    int size = snes_saveState(s, NULL);
    uint8_t *state = malloc(size);
    assert(state && snes_saveState(s, state) == size);
    for (unsigned i = 0; i < 2; ++i) {
        if (i) assert(snes_loadState(s, state, size));
        assert(d->math.done == d->math.ready && s->cartEvent == s->cycles + 2);
        snes_runCycles(s, 2);
        assert(result(c) == 33 && d->math.window == 0x635b && s->cartEvent == UINT64_MAX);
        put16(c, 0x2253, 7);
        snes_runCycles(s, 12);
        assert(result(c) == 54);
    }
    free(state);
    puts("PASS simultaneous completion and restore one slot before both results");
}

static void early_reads(Snes *s) {
    for (unsigned pass = 0; pass <= 1; ++pass) {
        batch = pass;
        for (unsigned wait = 0; wait <= 1; ++wait) {
            uint8_t code[] = {0x8d,0x54,0x22, 0xea, 0xad,6,0x23,0x85,0x40,
                              0xad,6,0x23,0x85,0x41,0xdb};
            if (!wait) memmove(code + 3, code + 4, sizeof code - 4);
            Sa1 *d = start(s, 0x200, code, sizeof code);
            put16(s->cart, 0x2251, 3);
            d->cpu.write(s->cart, 0x2253, 7);
            snes_runCycles(s, 64);
            assert(d->cpu.stopped && d->iram[0x40] == (wait ? 21 : 0) && d->iram[0x41] == 21);
        }
    }
    puts("PASS early and settled CPU reads with single ticks and quiet spans");
}

static void check_math(Snes *s) {
    early_reads(s);
    arithmetic(s);
    accumulate(s);
    bitstream(s);
    math_restore(s);
}
