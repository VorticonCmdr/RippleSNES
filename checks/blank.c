#include "snes.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

// Seed both fields so that writing the wrong row, width or field is observable.
static VideoField expected[2];

static void blank(Ppu *p, unsigned mode, bool pseudo, bool even) {
    ppu_reset(p);
    p->evenFrame = even;
    ppu_write(p, 0x33, 5 | (pseudo ? 8 : 0));
    ppu_write(p, 5, mode);
    p->m7matrix[1] = 128;
    p->m7matrix[3] = 256;
    bool wide = pseudo || mode == 5 || mode == 6;
    for (unsigned i = 0; i < 2; ++i) {
        VideoField *field = &p->fields[i];
        memset(field->main, 0x55, sizeof field->main);
        memset(field->sub, 0x66, sizeof field->sub);
        memset(field->tail, 0x77, sizeof field->tail);
        for (unsigned y = 0; y < 239; ++y) field->wide[y] = !wide;
    }
    memcpy(expected, p->fields, sizeof expected);
    VideoField *f = &expected[!even];
    for (unsigned y = 0; y < 239; ++y) {
        ppu_write(p, 0, 0x80 | (y & 15));
        memset(p->objPixelBuffer, 0x88, 256);
        memset(p->objPriorityBuffer, 2, 256);
        ppu_runLine(p, y + 1);
        assert(!p->rangeOver && !p->timeOver);
        if (mode == 7) {
            assert(p->m7startX == 128 * (y + 1));
            assert(p->m7startY == 256 * (y + 1));
        }
        f->wide[y] = wide;
        uint32_t *row = y < 224 ? f->main + 256 * (8 + y) : f->tail + 256 * (y - 224);
        for (unsigned x = 0; x < 256; ++x) {
            assert(p->objPixelBuffer[x] == 0 && p->objPriorityBuffer[x] == 2);
            row[x] = 0xff000000u;
            if (wide) f->sub[256 * y + x] = 0xff000000u;
        }
    }
    assert(!memcmp(expected, p->fields, sizeof expected));
    // Brightness zero still evaluates the 128 overlapping sprites in reset OAM.
    ppu_write(p, 0, 0);
    ppu_runLine(p, 1);
    assert(p->rangeOver);
    ppu_write(p, 0, 0x8f);
    ppu_runLine(p, 2);
    assert(p->rangeOver);
}

int main(void) {
    Snes *s = snes_init();
    for (unsigned mode = 0; mode < 8; ++mode)
        for (unsigned flags = 0; flags < 4; ++flags)
            blank(s->ppu, mode, flags & 1, flags & 2);
    snes_free(s);
    puts("PASS 7,648 blank lines, field isolation, Mode 7 starts and sprite status");
}
