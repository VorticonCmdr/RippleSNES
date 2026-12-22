#include "gsu.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static FILE *trace;
static unsigned steps, executed, stops, pixels;

bool observe(Cart *c) {
    Gsu *g = c->deviceState;
    if (g->pipeline == 0x4c) pixels++;
    if (!gsu_step(c)) return false;
    executed++;
    if (!(g->sfr & GSU_GO)) stops++;
    return true;
}

static uint32_t seed = 0x28cafe;
static uint32_t random_word(void) {
    seed ^= seed << 13;
    seed ^= seed >> 17;
    seed ^= seed << 5;
    return seed;
}

static void word(unsigned n) {
    fputc(n & 255, trace);
    fputc((n >> 8) & 255, trace);
}

#ifdef REFERENCE
extern bool reference(Gsu *, uint8_t *, uint8_t *);
#endif

static void check(Cart *c) {
    Gsu *g = c->deviceState;
#ifdef REFERENCE
    Gsu expected;
    uint8_t ram[32768];
    memcpy(&expected, g, sizeof expected);
    memcpy(ram, c->ram, sizeof ram);
    unsigned op = g->pipeline, flags = g->sfr;
    bool irq = reference(&expected, c->rom, ram);
#endif
    assert(gsu_step(c));
#ifdef REFERENCE
    if (memcmp(&expected, g, sizeof expected) || memcmp(ram, c->ram, sizeof ram) || c->irq != irq) {
        fprintf(stderr, "Mismatch at step %u opcode %02x flags %04x\n", steps, op, flags);
        for (unsigned i = 0; i < sizeof expected; ++i)
            if (((uint8_t *)&expected)[i] != ((uint8_t *)g)[i])
                fprintf(stderr, "offset %u expected %02x actual %02x\n", i,
                        ((uint8_t *)&expected)[i], ((uint8_t *)g)[i]);
        abort();
    }
#endif
    steps++;
    for (int i = 0; i < 16; ++i) word(g->r[i]);
    word(g->sfr);
    word(g->cbr);
    word(g->ramaddr);
    word(g->valid);
    word(g->valid >> 16);
    uint8_t fields[] = {g->pbr, g->rombr, g->rambr, g->romData, g->pipeline,
                        g->src, g->dst, g->por, g->colr, c->irq,
                        c->ram[g->ramaddr & 32767], c->ram[(g->ramaddr ^ 1) & 32767]};
    fwrite(fields, 1, sizeof fields, trace);
    fwrite(g->cache, 1, 512, trace);
}

static void vectors(Cart *c) {
    Gsu *g = c->deviceState;
    for (unsigned i = 0; i < c->romSize; ++i) c->rom[i] = random_word();
    for (unsigned i = 0; i < c->ramSize; ++i) c->ram[i] = random_word();
    const uint16_t edges[] = {0, 1, 127, 128, 255, 256, 0x7fff, 0x8000, 0xfffe, 0xffff};
    for (unsigned op = 0; op < 256; ++op) {
        if (op == 0x4c) continue;
        for (unsigned mode = 0; mode < 8; ++mode) {
            for (unsigned i = 0; i < 16; ++i) {
                cart_irq(c, false);
                *g = (Gsu){.pipeline = op, .src = i, .dst = (i + mode) & 15,
                           .sfr = GSU_GO | (i << 1) | ((mode & 3) << 8) | ((mode & 4) << 10),
                           .scmr = 0x18, .cfgr = (i & 1) << 7};
                for (int j = 0; j < 16; ++j) g->r[j] = random_word();
                if (i < 10) g->r[i] = edges[i];
                if (i == 14) g->r[15] = 0xffff;
                g->rombr = random_word() & 127;
                g->rambr = i & 1;
                g->pbr = i & 1 ? 0x70 : random_word() & 0x5f;
                g->romData = random_word();
                g->colr = random_word();
                g->por = random_word() & 31;
                g->ramaddr = random_word();
                if (i % 3 == 0) g->cbr = g->r[15] & 0xfff0;
                check(c);
            }
        }
    }
    printf("PASS %u instruction vectors\n", steps);
}

static void programs(Cart *c) {
    // Loop with an increment in the delay slot, odd-address SBK, and a
    // branch whose delay slot reads the target through FROM R15.
    static const uint8_t loop[] = {
        0xfc,3,0, 0xfd,6,0x80, 0xd1,0x3c,0xd2,
        0xf3,1,0, 0xb1,0x33, 0x43,0x3e,0x55,0x90,
        0xbf,0x05,3,0x14,0x00,0x00,0x4f,0x00,0x01
    };
    static const uint8_t buffer[] = {
        0xfe,0,0x90, 0xef,0xde,0x3d,0xef,0x3e,0xa0,8,
        0x3d,0xa1,8,0x21,0x3d,0x3e,0x62,0x00,0x01
    };
    // IWT R15 runs the byte following the operand before the new PC.
    static const uint8_t jump[] = {0xff,7,0x80,0xd6,0xd7,0,0,0xd8,0x00,0x01};
    const uint8_t *code[] = {loop, buffer, jump};
    const unsigned size[] = {sizeof loop, sizeof buffer, sizeof jump};
    Gsu *g = c->deviceState;
    for (int i = 0; i < 3; ++i) {
        *g = (Gsu){.pipeline = 1, .r = {[15] = 0x8000}, .sfr = GSU_GO, .scmr = 0x18};
        cart_irq(c, false);
        memcpy(c->rom, code[i], size[i]);
        c->rom[0x1000] = 0x37;
        c->rom[0x1001] = 0xa5;
        for (int j = 0; j < 64 && (g->sfr & GSU_GO); ++j) check(c);
        assert(c->irq && g->pipeline == 1 && !(g->sfr & GSU_GO));
        if (i == 0) {
            assert(g->r[1] == 3 && g->r[2] == 3 && c->ram[1] == 8 && !c->ram[0]);
            assert(g->r[4] == (uint16_t)~0x8019);
        } else if (i == 1) assert(g->r[1] == 0xa537);
        else assert(g->r[6] == 1 && !g->r[7] && g->r[8] == 1);
    }
    printf("PASS three programs, %u total steps\n", steps);
}

static void grants(Snes *s) {
    snes_reset(s, true);
    Gsu *g = s->cart->deviceState;
    // Run entirely from a CPU-populated cache. Park with a live WITH
    // prefix on STW until the host grants RAM, then retire exactly once.
    uint8_t code[16] = {0xa1,0x80,0x21,0x32,0xd1,0};
    for (int i = 0; i < 16; ++i) snes_write(s, 0x3100 + i, code[i]);
    snes_write(s, 0x301f, 0);
    snes_runCycles(s, 100);
    assert(g->pipeline == 0x32 && g->src == 1 && g->dst == 1 && g->r[1] == 0xff80);
    Gsu before;
    memcpy(&before, g, sizeof before);
    snes_runCycles(s, 100);
    assert(snes_read(s, 0x3030) & GSU_GO);
    assert(!memcmp(&before, g, sizeof before));
    snes_write(s, 0x303a, GSU_RAN);
    snes_runCycles(s, 100);
    assert(g->r[1] == 0xff81 && s->cart->ram[0] == 0x80 && s->cart->ram[1] == 0xff);
    assert(s->cart->irq && s->cpu->irqWanted);
    assert(snes_read(s, 0x3031) == 128 && !s->cpu->irqWanted);
    // A cached program can write R14 without owning ROM. Preserve the
    // pending read and destination until GETB can consume the new byte.
    snes_reset(s, true);
    uint8_t getb[16] = {0xfe, 0x34, 0x92, 0x13, 0xef, 0};
    for (int i = 0; i < 16; ++i) snes_write(s, 0x3100 + i, getb[i]);
    s->cart->rom[0x1234] = 0xb9;
    snes_write(s, 0x3037, 0x80);
    snes_write(s, 0x3030, GSU_GO);
    snes_runCycles(s, 100);
    assert(g->pipeline == 0xef && (g->sfr & GSU_R) && g->dst == 3 && !g->r[3]);
    snes_write(s, 0x303a, GSU_RON);
    snes_runCycles(s, 100);
    assert(g->r[3] == 0xb9 && !(g->sfr & (GSU_GO | GSU_R | GSU_IRQ)) && !s->cart->irq);

    snes_reset(s, true);
    s->cart->rom[0] = 0xf1;
    s->cart->rom[1] = 0x34;
    s->cart->rom[2] = 0x12;
    s->cart->rom[3] = 0x4c;
    snes_write(s, 0x301f, 0x80);
    snes_runCycles(s, 100);
    assert(g->r[15] == 0x8000 && !g->r[1]);
    snes_write(s, 0x303a, GSU_RON);
    snes_runCycles(s, 100);
    assert(g->pipeline == 0x4c && g->r[1] == 0x1234 && !s->cart->irq);
    snes_write(s, 0x3030, 0);
    assert(s->cartEvent == UINT64_MAX);
    puts("PASS grant stalls, CPU cache, IRQ, deferred pixel instruction");
}

static void probe(const char *path) {
    FILE *f = fopen(path, "rb");
    assert(f);
    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    assert(size > 0 && size <= 0x100200);
    rewind(f);
    uint8_t *rom = malloc(size);
    assert(fread(rom, 1, size, f) == (size_t)size);
    fclose(f);
    Snes *s = snes_init();
    assert(snes_loadRom(s, rom, size) && s->cart->type == 5);
    free(rom);
    executed = stops = pixels = 0;
    unsigned frames = 0;
    while (frames < 600 && !pixels) {
        snes_runFrame(s);
        frames++;
    }
    printf("Local probe: %u frames, %u steps including pipeline priming, %u STOPs, pixel reached: %s\n",
           frames, executed, stops, pixels ? "yes" : "no");
    snes_free(s);
}

int main(int argc, char **argv) {
    Snes *s = snes_init();
    uint8_t *rom = calloc(1, 1 << 20);
    rom[0] = 0x78;
    rom[0x7fd5] = 0x20;
    rom[0x7fd6] = 0x13;
    rom[0x7fd7] = 10;
    rom[0x7fdc] = rom[0x7fdd] = 0xff;
    rom[0x7ffd] = 0x80;
    assert(snes_loadRom(s, rom, 1 << 20) && s->cart->type == 5);
    free(rom);
    trace = fopen(argv[1], "wb");
    assert(trace);
    vectors(s->cart);
    programs(s->cart);
    assert(!fclose(trace));
    grants(s);
    snes_free(s);
    if (argc > 2) probe(argv[2]);
    return 0;
}
