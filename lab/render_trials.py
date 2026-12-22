"""Small, independent edits to temporary G15 headers for the rendering study."""


def sprites(core, edit):
    # Skip transparent spans before testing pixel priority and window state.
    edit(core / 'scanline.h', '''        for (int x = 0; x < 256; x++) {
            unsigned obj = ppu->objPixelBuffer[x];''', '''        for (int x = 0; x < 256; x++) {
            if (!(x & 15) && !wasm_v128_any_true(wasm_v128_load(ppu->objPixelBuffer + x))) {
                x += 15;
                continue;
            }
            unsigned obj = ppu->objPixelBuffer[x];''')


def palette(core, edit):
    # The cache is zeroed on reset. Refresh only completed CGRAM writes and
    # rebuild from restored words on load. Direct color keeps its fallback.
    edit(core / 'ppu_cache.h', '    bool needSub;', '''    bool needSub;
    uint32_t rgb[256];''')
    edit(core / 'ppu.c', '#include "composition.h"', '''#include "composition.h"
static uint32_t unpack_rgb(unsigned c) {
    return (c & 31) | ((c & 992) << 3) | ((c & 31744) << 6);
}''')
    edit(core / 'ppu.c', '  sh_handleWordArray(sh, ppu->cgram, 0x100);',
         '''  sh_handleWordArray(sh, ppu->cgram, 0x100);
  if(!sh->saving)
    for(int i = 0; i < 256; i++) ppu->cache.rgb[i] = unpack_rgb(ppu->cgram[i]);''')
    edit(core / 'ppu.c', '        ppu->cgram[ppu->cgramPointer++] = (val << 8) | ppu->cgramBuffer;',
         '''        unsigned rgb = (val << 8) | ppu->cgramBuffer;
        ppu->cache.rgb[ppu->cgramPointer] = unpack_rgb(rgb);
        ppu->cgram[ppu->cgramPointer++] = rgb;''')
    path = core / 'simd_color.h'
    text = path.read_text()
    edit(path, text[text.index('    v128_t rgb ='):text.index('\n}')],
         '''    const uint32_t *rgb = p->cache.rgb;
    return wasm_i32x4_make(rgb[src[0] & 255], rgb[src[1] & 255],
                           rgb[src[2] & 255], rgb[src[3] & 255]);''')


def setup(core, edit):
    # Only the old pixel fallback consumes the per-screen priority lists.
    # needSub is still required on every active line.
    edit(core / 'composition.h', '    for (int sub = 0; sub < 2; ++sub) {',
         '''    if (mode < 10 && (SCAN_MODES & (1u << ppu->mode))) return;
    for (int sub = 0; sub < 2; ++sub) {''')
    edit(core / 'ppu_cache.h', '    bool needSub;', '''    bool needSub;
    unsigned rankKey;
    uint32_t ranks[5][4];''')
    edit(core / 'scanline.h', '''    uint32_t rank[5][4] = {0};
    for (int i = 0; i < layerCountPerMode[mode]; i++) {
        rank[layersPerMode[mode][i]][prioritysPerMode[mode][i]] =
            (uint32_t)(layerCountPerMode[mode] - i) << 16;
    }''', '''    uint32_t (*rank)[4] = ppu->cache.ranks;
    if (ppu->cache.rankKey != mode + 1u) {
        ppu->cache.rankKey = mode + 1u;
        memset(rank, 0, sizeof ppu->cache.ranks);
        for (int i = 0; i < layerCountPerMode[mode]; i++)
            rank[layersPerMode[mode][i]][prioritysPerMode[mode][i]] =
                (uint32_t)(layerCountPerMode[mode] - i) << 16;
    }''')
