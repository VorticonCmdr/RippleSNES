// Exercise actual register writes between scanlines. Include the temporary
// core so the trace can also report the winning layer before color math.
#include <assert.h>
#ifdef SCAN_MODES
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

static bool captured;
static uint32_t samples[2][256];
static unsigned rendered[8], fallback, blank;

static void capture_row(const uint32_t *main, const uint32_t *sub) {
    assert(!captured);
    captured = true;
    memcpy(samples[0], main, sizeof samples[0]);
    if (sub) memcpy(samples[1], sub, sizeof samples[1]);
}
#endif
#include <ppu.c>

static uint32_t seed = 0x85e7214b;

static uint32_t next(void) {
    seed ^= seed << 13;
    seed ^= seed >> 17;
    seed ^= seed << 5;
    return seed;
}

static void vram(Ppu *p, unsigned address, unsigned control, unsigned port) {
    ppu_write(p, 0x15, control);
    ppu_write(p, 0x16, address);
    ppu_write(p, 0x17, address >> 8);
    ppu_write(p, port, next());
}

static void report(Ppu *p, int line) {
#ifdef SCAN_MODES
    captured = false;
#endif
    ppu_runLine(p, line);
#ifdef SCAN_MODES
    assert(captured == (!p->forcedBlank && (SCAN_MODES & (1u << p->mode))));
    if (captured) ++rendered[p->mode];
    else if (p->forcedBlank) ++blank;
    else ++fallback;
#endif
    uint32_t out[512];
#ifdef VIDEO_RGBA
    video_expand(&p->fields[!p->evenFrame], line - 1, out);
#else
    const uint8_t *src = p->pixelBuffer + (line - 1 + (p->evenFrame ? 0 : 239)) * 2048;
    for (int i = 0; i < 512; i++, src += 4)
        out[i] = 0xff000000u | src[3] | (src[2] << 8) | (src[1] << 16);
#endif
    fwrite(out, sizeof out, 1, stdout);
    fwrite(p->objPixelBuffer, 1, 256, stdout);
    fwrite(p->objPriorityBuffer, 1, 256, stdout);
    putchar(p->rangeOver);
    putchar(p->timeOver);
#ifdef CHECK_SCREENS
    // Include the winning layer and unblended channels even when the final
    // image clips them to black. Ignore only an unobservable sub row.
    memset(out, 0, sizeof out);
    bool math = false;
    for (int i = 0; i < 6; i++) math |= p->mathEnabled[i];
    bool needSub = p->pseudoHires || p->mode == 5 || p->mode == 6 ||
                   (math && p->addSubscreen && p->preventMathMode != 3);
    for (int sub = 0; sub < 2; sub++) {
        if (p->forcedBlank || (sub && !needSub)) continue;
        for (int x = 0; x < 256; x++) {
            int r, g, b, layer;
#ifdef SCAN_MODES
            if (captured)
                layer = scan_color(p, samples[sub][x], &r, &g, &b);
            else
#endif
                layer = ppu_getPixel(p, x, line, sub, &r, &g, &b);
            out[sub * 256 + x] = layer | (r << 8) | (g << 16) | (b << 24);
        }
    }
    fwrite(out, sizeof out, 1, stdout);
#else
    for (int x = 0; x < 256; x++) {
        int r, g, b;
        putchar(p->forcedBlank ? 255 : ppu_getPixel(p, x, line, false, &r, &g, &b));
    }
#endif
}

// Reuse the same row at all depths and change one plane byte at a time.
// Mutate tile zero after saving, prime the cache, then restore and re-read.
static void hot(Ppu *p) {
    ppu_reset(p);
    ppu_handleFrameStart(p);
    ppu_write(p, 0, 15);
    ppu_write(p, 1, 3 << 5);
    ppu_write(p, 0x2c, 1);
    ppu_write(p, 7, 0x20);
    report(p, 1);
    assert(p->rangeOver && p->timeOver); // all 128 sprites transparent
    ppu_write(p, 0x21, 0);
    for (int i = 0; i < 256; i++) {
        unsigned color = next() & 0x7fff;
        ppu_write(p, 0x22, color);
        ppu_write(p, 0x22, color >> 8);
    }
    for (int i = 0; i < 96; i++) {
        // Line 8 looks up row 0. Exercise the high VRAM mirror too.
        vram(p, ((i & 3) << 3) | ((i & 8) << 12), 0x80, 0x18 + ((i >> 2) & 1));
        for (int j = 0; j < 3; j++) {
            ppu_write(p, 5, (int[]){0, 1, 3}[j]);
            report(p, 8);
        }
    }
    StateHandler *save = sh_init(true, NULL, 0);
    ppu_handleState(p, save);
    vram(p, 0, 0, 0x18);
    report(p, 8);
    StateHandler *load = sh_init(false, save->data, save->offset);
    ppu_handleState(p, load);
    report(p, 8);
    sh_free(load);
    sh_free(save);
}

#ifdef TILE_ROWS
// Prime all three interpretations of each physical word and check the
// decoded indices independently after a single low or high port write.
static void all_writes(Ppu *p) {
    ppu_reset(p);
    for (unsigned remap = 0; remap < 4; remap++) {
        for (unsigned ptr = 0; ptr < 65536; ptr++) {
            for (unsigned high = 0; high < 2; high++) {
                ppu_write(p, 0x15, (remap << 2) | (high << 7));
                ppu_write(p, 0x16, ptr);
                ppu_write(p, 0x17, ptr >> 8);
                unsigned adr = ppu_getVramRemap(p) & 0x7fff;
                unsigned rows[3];
                for (int k = 0; k < 3; k++) {
                    unsigned size = 8u << k;
                    rows[k] = (adr / size) * size + (adr % 8);
                    tile_row(p, rows[k], 2 << k);
                }
                unsigned old = p->vram[adr] >> (8 * high);
                ppu_write(p, 0x18 + high, old ^ 0xa5);
                for (int k = 0; k < 3; k++) {
                    int depth = 2 << k;
                    const TileRow *row = tile_row(p, rows[k], depth);
                    unsigned any = 0;
                    for (int bit = 0; bit < 8; bit++) {
                        unsigned expected = 0;
                        for (int plane = 0; plane < depth; plane++) {
                            unsigned word = p->vram[rows[k] + 8 * (plane / 2)];
                            unsigned shift = bit + 8 * (plane % 2);
                            expected |= ((word >> shift) & 1) << plane;
                        }
                        assert(row->pixel[bit] == expected);
                        any |= expected;
                    }
                    assert(row->empty == !any);
                }
            }
        }
    }
}
#endif

#include "simd.h"

#ifdef SPRITE_GROUPS
static void sprite_groups(Ppu *p) {
    // All possible occupancy masks, including only the first or last lane.
    uint8_t bytes[18] = {0};
    bytes[0] = bytes[17] = 0xff;
    for (unsigned mask = 0; mask < 65536; ++mask) {
        for (int i = 0; i < 16; ++i)
            bytes[i + 1] = mask & (1u << i) ? 0x81 : 0;
        assert(sprites_empty(bytes + 1) == !mask);
    }

    // One opaque pixel among stale priority bytes. Exercise every group
    // boundary, both palette classes, all priorities and both screens.
    ppu_reset(p);
    p->forcedBlank = false;
    p->mode = 1;
    p->pseudoHires = true;
    p->layer[4].mainScreenEnabled = p->layer[4].subScreenEnabled = true;
    active_layers(p);
    memset(p->objPriorityBuffer, 3, sizeof p->objPriorityBuffer);
    for (int x = 0; x < 256; ++x) {
        unsigned obj = x & 1 ? 0x81 : 0xff;
        unsigned layer = x & 1 ? 6 : 4;
        p->objPixelBuffer[x] = obj;
        p->objPriorityBuffer[x] = x & 3;
        Scanline row;
        scan_render(p, 1, &row);
        for (int i = 0; i < 256; ++i) {
            assert(row.main[i] == row.sub[i]);
            if (i == x) {
                assert((row.main[i] & 255) == obj);
                assert(((row.main[i] >> LAYER_SHIFT) & 7) == layer);
            } else assert(row.main[i] == 0);
        }
        p->objPixelBuffer[x] = 0;
    }

    // Exhaust the 16-group occupancy patterns too. Alternate the occupied
    // lane between the first and last byte of each group.
    for (unsigned groups = 0; groups < 65536; ++groups) {
        for (int i = 0; i < 16; ++i) {
            int x = i * 16 + (i & 1 ? 0 : 15);
            p->objPixelBuffer[x] = groups & (1u << i) ? 0x8f : 0;
        }
        Scanline row;
        scan_render(p, 1, &row);
        for (int x = 0; x < 256; ++x) {
            assert((row.main[x] & 255) == p->objPixelBuffer[x]);
            assert(row.main[x] == row.sub[x]);
        }
    }
}
#endif

#ifdef TEST_PALETTE
static void check_palette(Ppu *p, unsigned index, unsigned expected) {
    assert(p->cgram[index] == expected);
#ifdef DECODED_PALETTE
    unsigned r = expected & 31, g = (expected >> 5) & 31, b = (expected >> 10) & 31;
    assert(p->cache.rgb[index] == (r | (g << 8) | (b << 16)));
#endif
}

static void palette_writes(Ppu *p) {
    ppu_reset(p);
    for (unsigned word = 0; word < 65536; word++) {
        unsigned index = word & 255;
        assert(p->cgramPointer == index);
        ppu_write(p, 0x22, word);
        check_palette(p, index, word < 256 ? 0 : word - 256);
        ppu_write(p, 0x22, word >> 8);
        check_palette(p, index, word);
    }
    // Changing the address cancels an incomplete write. Save with a new
    // low byte pending at 255. Loading must preserve the old visible color.
    ppu_write(p, 0x22, 0x37);
    ppu_write(p, 0x21, 255);
    ppu_write(p, 0x22, 0x53);
    StateHandler *save = sh_init(true, NULL, 0);
    ppu_handleState(p, save);
    check_palette(p, 0, 0xff00);
    check_palette(p, 255, 0xffff);
    ppu_write(p, 0x22, 0x12);
    check_palette(p, 255, 0x1253);
    ppu_reset(p);
    for (int i = 0; i < 256; i++) check_palette(p, i, 0);
    StateHandler *load = sh_init(false, save->data, save->offset);
    ppu_handleState(p, load);
    for (int i = 0; i < 256; i++) check_palette(p, i, 0xff00 + i);
    ppu_write(p, 0x22, 0xab);
    check_palette(p, 255, 0xab53);
    assert(p->cgramPointer == 0 && !p->cgramSecondWrite);
    // Reads use the shared latch and open bus. They must not update RGB.
    ppu_write(p, 0x21, 255);
    assert(ppu_read(p, 0x3b) == 0x53);
    assert(ppu_read(p, 0x3b) == 0x2b);
    check_palette(p, 255, 0xab53);
    sh_free(load);
    sh_free(save);
}
#endif

#ifdef TEST_PRIORITIES
static void priority_line(Ppu *p, int line, int mode, int sub) {
    p->snes->vPos = line;
    ppu_write(p, 5, mode == 8 ? 9 : mode == 9 ? 7 : mode);
    ppu_write(p, 0x33, (mode == 9 ? 0x40 : 0) | (sub == 2 ? 8 : 0));
    ppu_write(p, 0x30, sub == 0 ? 0x32 : 2);
    ppu_write(p, 0x31, 0x3f);
    report(p, line);
#ifdef REUSE_PRIORITIES
    assert(p->cache.needSub == (sub != 0 || mode == 5 || mode == 6));
    if (captured) {
        assert(p->cache.rankKey == mode + 1u);
        uint32_t expected[5][4] = {0};
        for (int i = 0; i < layerCountPerMode[mode]; ++i)
            expected[layersPerMode[mode][i]][prioritysPerMode[mode][i]] =
                (layerCountPerMode[mode] - i) << 16;
        assert(!memcmp(expected, p->cache.ranks, sizeof expected));
    }
#endif
}

static void priority_changes(Ppu *p) {
    uint32_t saved = seed;
    ppu_reset(p);
    ppu_handleFrameStart(p);
    for (int i = 0; i < 32768; ++i) p->vram[i] = next();
    for (int i = 0; i < 512; ++i) ppu_write(p, 0x22, next());
    for (int i = 0; i < 544; ++i) ppu_write(p, 4, next());
    ppu_write(p, 0, 15);
    ppu_write(p, 0x2c, 31);
    ppu_write(p, 0x2d, 31);
    // All 100 transitions, including a change in subscreen use without
    // changing the priority order. Compare actual pixels to LakeSnes.
    for (int i = 0; i < 100; ++i) {
        priority_line(p, 2 * i + 1, i / 10, 0);
        priority_line(p, 2 * i + 2, i % 10, 1 + (i & 1));
    }
    priority_line(p, 201, 8, 1);
    StateHandler *save = sh_init(true, NULL, 0);
    ppu_handleState(p, save);
    priority_line(p, 202, 9, 2);
    StateHandler *load = sh_init(false, save->data, save->offset);
    ppu_handleState(p, load);
#ifdef REUSE_PRIORITIES
    assert(!p->cache.rankKey);
#endif
    // Render immediately from the restored registers without rewriting them.
    p->snes->vPos = 203;
    report(p, 203);
    sh_free(load);
    sh_free(save);
    seed = saved;
}
#endif

int main(void) {
#ifdef SIMD_CONVERT
    test_color();
#endif
#ifdef SIMD_ECHO
    test_echo();
#endif
    Snes *s = snes_init();
    snes_reset(s, true);
    Ppu *p = s->ppu;
    ppu_setPixelOutputFormat(p, ppu_pixelOutputFormatBGRX);
#ifdef TILE_ROWS
    all_writes(p);
#endif
#ifdef SPRITE_GROUPS
    sprite_groups(p);
#endif
#ifdef TEST_PALETTE
    palette_writes(p);
#endif
#ifdef TEST_PRIORITIES
    priority_changes(p);
#endif
    hot(p);
    for (int frame = 0; frame < 32; frame++) {
        if (frame % 8 == 0) {
            ppu_reset(p);
            // Seed only cold memory directly. All subsequent changes go
            // through the real ports, including remapping and wrapping.
            for (int i = 0; i < 32768; i++) p->vram[i] = next();
            for (int i = 0; i < 544; i++) ppu_write(p, 4, next());
            for (int i = 0; i < 512; i++) ppu_write(p, 0x22, next());
        }
        ppu_handleFrameStart(p);
        for (int line = 1; line <= 239; line++) {
#ifdef CHECK_SCREENS
            s->vPos = line;
#endif
            bool simple = frame % 8 == 1;
            ppu_write(p, 0, (line % 53 ? 0 : 128) | (next() & 15));
            ppu_write(p, 5, simple ? 1 | (next() & 8) : next());
            if (line % 7 == 1) {
                ppu_write(p, 1, next());
                ppu_write(p, 6, simple ? 0 : next());
                ppu_write(p, 0x33, simple ? 0 : next());
                for (int a = 7; a <= 0x14; a++) ppu_write(p, a, next());
                for (int a = 0x1a; a <= 0x20; a++) ppu_write(p, a, next());
            }
            if (line % 3 == 1) {
                for (int a = 0x23; a <= 0x32; a++) ppu_write(p, a, next());
                if (simple) ppu_write(p, 0x30, next() & 0xfe);
            }
            if (line % 4 == 2) {
                ppu_write(p, 2, next());
                ppu_write(p, 3, 0x80 | (next() & 1));
                for (int i = 0; i < 4; i++) ppu_write(p, 4, next());
            }
#ifdef TEST_PALETTE
            // Leave a low byte pending across one rendered line. Vary
            // backdrop, layer and sprite entries without changing the RNG.
            if (line & 1) {
                ppu_write(p, 0x21, line % 5 ? frame * 17 + line : 0);
                ppu_write(p, 0x22, line * 31);
            } else ppu_write(p, 0x22, line * 43 + frame);
#endif
            unsigned address = line % 23 ? next() : 0xffff;
            unsigned control = next();
            vram(p, address, control, 0x18);
            ppu_write(p, 0x19, next());
            report(p, line);
        }
    }
#ifdef SCAN_MODES
    assert(blank && (fallback > 0) == (SCAN_MODES != 255));
    fprintf(stderr, "Modes 0–7");
    for (int i = 0; i < 8; ++i) {
        assert((rendered[i] > 0) == !!(SCAN_MODES & (1u << i)));
        fprintf(stderr, " %u", rendered[i]);
    }
    fprintf(stderr, ", fallback %u, blank %u\n", fallback, blank);
#endif
    snes_free(s);
    return ferror(stdout);
}
