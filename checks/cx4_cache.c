#include "cx4.h"
#include "cx4_table.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static void word(Cart *c, unsigned page, unsigned pc, unsigned op) {
    unsigned i = 0x10000 + page * 512 + pc * 2;
    c->rom[i] = op;
    c->rom[i+1] = op >> 8;
}

static void setup(Snes *s) {
    snes_reset(s, true);
    snes_write(s, 0x7f4a, 0x80);
    snes_write(s, 0x7f4b, 2);
}

static void load(Snes *s, unsigned page, unsigned slot) {
    snes_write(s, 0x7f4d, page);
    snes_write(s, 0x7f48, slot);
}

void check_cx4_cache(Snes *s) {
    Cart *c = s->cart;
    Cx4 *d = c->deviceState;
    Cx4Cpu *r = &d->cpu;
    r->running = true;
    for (unsigned i = 0; i < 1024; ++i) {
        r->a = 0x123400 + i;
        r->pc = 0;
        cx4_execute(d, 0x7000);
        assert(r->rom == cx4_table[i]);
        r->rom = 0;
        cx4_execute(d, 0x7400 | i);
        assert(r->rom == cx4_table[i]);
    }
    setup(s);
    for (unsigned i = 0; i < 512; ++i) c->rom[0x10000+i] = i * 31;
    load(s, 0, 0);
    assert(d->valid == 1 && !memcmp(d->code[0], c->rom + 0x10000, 512));
    word(c, 0, 0, 0x6702); // P = 2
    word(c, 0, 1, 0x2a03); // call 2:03
    word(c, 0, 2, 0xfc00);
    word(c, 2, 3, 0x6439);
    word(c, 2, 4, 0x3c00);
    assert(!d->code[0][0]); // a changed backing byte is invisible until preload
    snes_write(s, 0x7f4c, 3);
    load(s, 2, 1);
    load(s, 0, 0);
    assert(d->valid == 3 && d->code[0][0] == 2);
    snes_write(s, 0x7f4f, 0);
    for (unsigned i = 0; i < 5; ++i) assert(cx4_step(c));
    assert(!r->running && r->a == 0x39 && !r->pb && !d->io[8]);
    snes_write(s, 0x7f4d, 3);
    snes_write(s, 0x7f4f, 0);
    assert(!cx4_step(c) && !r->running); // locked miss

    setup(s);
    load(s, 0, 0);
    snes_write(s, 0x7f4c, 2); // miss must replace current page, RET reloads it
    snes_write(s, 0x7f4f, 0);
    for (unsigned i = 0; i < 3; ++i) assert(cx4_step(c));
    assert(d->tag[0] == 0x28400 && d->valid == 1);
    assert(cx4_step(c) == 3 && cx4_step(c) == 1);
    assert(d->tag[0] == 0x28000 && !r->running);

    for (unsigned lock = 0; lock <= 1; ++lock) {
        setup(s);
        word(c, 0, 254, 0x6701);
        word(c, 0, 255, 0x645a);
        word(c, 1, 0, 0x08ff);
        word(c, 1, 255, 0x6433);
        load(s, 0, 0);
        snes_write(s, 0x7f4c, lock * 2);
        snes_write(s, 0x7f4f, 254);
        assert(cx4_step(c) == 1 && cx4_step(c) == 1);
        assert(r->a == 0x5a && r->running == !lock);
        if (!lock) {
            assert(cx4_step(c) == 3 && d->io[8] == 1 && r->pb == 1 && r->pc == 255);
            assert(cx4_step(c) == 1 && r->a == 0x33 && !r->running);
        }
    }
    setup(s);
    snes_write(s, 0x7f4e, 0x7f);
    load(s, 255, 0);
    assert(d->tag[0] == 0x27e00);
    snes_write(s, 0x7f49, 1);
    snes_write(s, 0x7f4e, 0);
    load(s, 0, 1);
    assert(d->tag[1] == 0x28001 && !memcmp(d->code[1], c->rom + 0x10001, 512));
    setup(s);
    assert(!d->valid && !r->running);
    puts("PASS all 1024 constants, cache preload, locks, eviction, returns, rollover and address wrap");
}
