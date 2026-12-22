#include "snes.h"
#include <assert.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void arrays(void) {
    uint8_t bytes[] = {0x59, 0x31, 0x82};
    uint16_t words[] = {0xabcd, 0x01ff};
    uint8_t buf[8] = {0};
    StateHandler sh = {.saving = true, .bounded = true, .allocSize = 7, .data = buf};
    sh_handleByteArray(&sh, bytes, 3);
    sh_handleWordArray(&sh, words, 2);
    assert(sh.offset == 7 && !sh.failed);
    assert(!memcmp(buf, (uint8_t[]){0x59, 0x31, 0x82, 0xcd, 0xab, 0xff, 1, 0}, 8));
    sh_handleByteArray(&sh, bytes, 1);
    assert(sh.failed && buf[7] == 0);
    sh = (StateHandler){.saving = true, .bounded = true, .allocSize = 7};
    sh_handleByteArray(&sh, bytes, 0);
    assert(!sh.failed && sh.offset == 0);
    sh_handleWordArray(&sh, words, INT_MAX);
    assert(sh.failed && sh.offset == 0);
}

static void snapshot(Snes *s, int ram) {
    uint8_t rom[32768] = {0};
    cart_load(s->cart, 1, rom, sizeof rom, ram);
    snes_reset(s, true);
    for (int i = 0; i < ram; ++i) s->cart->ram[i] = i * 31 + (i >> 10);
    for (unsigned i = 0; i < sizeof s->ram; ++i) s->ram[i] = i * 27;
    for (unsigned i = 0; i < 32768; ++i) s->ppu->vram[i] = i * 257 + 19;
    const int size = snes_saveState(s, NULL);
    assert(size > ram && snes_writeState(s, NULL, size) == size);
    assert(!snes_writeState(s, NULL, size - 1));
    uint8_t *ref = malloc(size), *buf = malloc(size + 2);
    assert(ref && buf && snes_saveState(s, ref) == size);
    // Guard both ends of a deliberately unaligned output region.
    const int capacities[] = {-1, 0, 1, 11, 12, 4096, 131072, size - 1, size};
    for (unsigned i = 0; i < sizeof capacities / sizeof *capacities; ++i) {
        int n = capacities[i];
        memset(buf, 0x5a, size + 2);
        int written = snes_writeState(s, buf + 1, n);
        assert(written == (n == size ? size : 0));
        assert(buf[0] == 0x5a);
        for (int j = n > 0 ? n : 0; j <= size; ++j) assert(buf[j + 1] == 0x5a);
    }
    assert(!memcmp(ref, buf + 1, size));
    assert(snes_loadState(s, buf + 1, size));
    free(buf);
    free(ref);
}

int main(void) {
    arrays();
    Snes *s = snes_init();
    snapshot(s, 0);
    for (int ram = 2048; ram <= 524288; ram *= 2) snapshot(s, ram);
    snes_free(s);
    puts("PASS bounded output, little-endian arrays and legacy state parity at 10 SRAM sizes");
}
