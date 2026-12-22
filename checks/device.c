// Synthetic 32 KiB LoROM + private timer + 8 KiB work RAM. Test build
// only. A timer completion changes RAM ownership and raises a level IRQ.
#include <stddef.h>
#include "snes.h"

typedef struct {
    uint64_t due;
    uint8_t late, reads, unexpected, latch;
    bool locked;
} TestTimer;

static void timer_reset(Cart *c) {
    *(TestTimer *)c->deviceState = (TestTimer){0};
}

static void timer_sync(Cart *c, uint64_t now) {
    TestTimer *t = c->deviceState;
    if (t->due && now >= t->due) {
        t->late = now == t->due ? 0 : 1;
        t->due = 0;
        t->locked = false;
        c->ram[0] = ++t->latch;
        cart_irq(c, true);
    }
}

static uint8_t timer_read(Cart *c, uint8_t bank, uint16_t a) {
    TestTimer *t = c->deviceState;
    if (bank == 0x70) {
        t->reads++;
        return t->locked ? 0xee : c->ram[a & 8191];
    }
    if (a >= 0x8000) return c->rom[a & 0x7fff];
    switch (a) {
        case 0x3000: return t->locked;
        case 0x3001: return t->late;
        case 0x3002: return c->irq | c->snes->inIrq << 1 | c->snes->cpu->irqWanted << 2;
        case 0x3003: return t->reads;
        case 0x3004: return t->unexpected;
        default: return c->snes->openBus;
    }
}

static void timer_write(Cart *c, uint8_t bank, uint16_t a, uint8_t v) {
    TestTimer *t = c->deviceState;
    if (bank == 0x70) {
        if (!t->locked) c->ram[a & 8191] = v;
    } else if (a == 0x3000) {
        t->locked = true;
        t->due = c->snes->cycles + (v ? 2 * v : 400000);
        cart_schedule(c, t->due);
    } else if (a == 0x3002) {
        cart_irq(c, false);
    } else if (a == 0x3003) {
        t->latch = v;
    } else {
        t->unexpected++;
    }
}

static void timer_state(Cart *c, StateHandler *sh) {
    TestTimer *t = c->deviceState;
    sh_handleLongLongs(sh, &t->due, NULL);
    sh_handleBytes(sh, &t->late, &t->reads, &t->unexpected, &t->latch, NULL);
    sh_handleBools(sh, &t->locked, NULL);
}

const CartDevice *test_device(const uint8_t *h, unsigned offset, unsigned length) {
    static const CartDevice timer = {
        .mapper = 255, .version = 1, .bytes = sizeof(TestTimer), .ramBytes = 8192,
        .reset = timer_reset, .sync = timer_sync, .read = timer_read,
        .write = timer_write, .state = timer_state,
    };
    return offset == 0x7fc0 && length == 32768 && h[0x15] == 0x20 &&
           h[0x16] == 0xe3 && h[0x17] == 5 && !h[0x18] ? &timer : NULL;
}
