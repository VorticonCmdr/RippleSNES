"""Build SIMD diagnostics and trials in temporary copies of the renderer."""
from functools import partial
import shutil
import sys

from build import ROOT, build
from lab import bus, render_trials

OUT = ROOT / 'build/render'
TRIALS = ('sprites', 'palette', 'setup')
VARIANTS = ('release', 'split', 'counts', *TRIALS, 'combined')


def edit(path, old, new):
    text = path.read_text()
    if text.count(old) != 1:
        raise ValueError(f'Expected one {old!r} in {path.name}')
    path.write_text(text.replace(old, new))


def split(core):
    # Keep inner pixel loops optimized. Only cross a function boundary per
    # line or layer, never per tile or pixel.
    scan = core / 'scanline.h'
    text = scan.read_text()
    start = text.index('static void scan_render(')
    obj = text.index('    if (ppu->layer[4].mainScreenEnabled', start)
    end = text.index('\n}', obj)
    scan.write_text(text[:start] + """static __attribute__((noinline)) void scan_objects(
    Ppu *ppu, Scanline *row, const uint32_t rank[5][4]) {
""" + text[obj:end] + '\n}\n\n' + text[start:obj] + '    scan_objects(ppu, row, rank);' + text[end:])
    ppu = core / 'ppu.c'
    edit(ppu, 'void ppu_runLine(Ppu* ppu, int line) {', """static __attribute__((noinline)) void scan_scalar(Ppu *ppu, int line, Scanline *row) {
  for(int x = 0; x < 256; x++) ppu_handlePixel(ppu, x, line, row);
}

void ppu_runLine(Ppu* ppu, int line) {""")
    edit(ppu, 'for(int x = 0; x < 256; x++) ppu_handlePixel(ppu, x, line, &colors);',
         'scan_scalar(ppu, line, &colors);')
    for file, functions in {
        'ppu.c': ['void ppu_evaluateSprites(Ppu* ppu, int line) {'],
        'composition.h': ['void active_layers(', 'void window_spans('],
        'scanline.h': ['void scan_render('],
        'background.h': ['void scan_tiles(', 'void scan_affine('],
        'mode1.h': ['void mode1_background('],
        'simd_color.h': ['bool simd_output('],
    }.items():
        for signature in functions:
            edit(core / file, 'static ' + signature, 'static __attribute__((noinline)) ' + signature)


def prepare(variant, core):
    for header in (ROOT / 'core').glob('*.h'):
        shutil.copyfile(header, core / header.name)
    if variant == 'split':
        split(core)
    elif variant in ('counts', 'priorities'):
        shutil.copyfile(ROOT / 'lab/render_counts.h', core / 'render_counts.h')
        edit(core / 'ppu.c', '#include "scanline.h"',
             '#include "render_counts.h"\n#include "scanline.h"')
        if variant == 'priorities':
            edit(core / 'scanline.h', '        ppu->cache.rankKey = mode + 1u;',
                 '        ++stats.rebuilds;\n        ppu->cache.rankKey = mode + 1u;')
        edit(core / 'ppu.c', '  if(ppu->forcedBlank) {\n    if(ppu->mode == 7)',
             '  if(ppu->forcedBlank) {\n    ++stats.blank;\n    if(ppu->mode == 7)')
        edit(core / 'ppu.c', '    scan_render(ppu, line, &colors);',
             '    scan_render(ppu, line, &colors);\n    count_line(ppu);')
    else:
        for name in TRIALS if variant == 'combined' else (variant,):
            getattr(render_trials, name)(core, edit)


def compile_player(variant, *, g18=False, dest=None):
    dest = dest or OUT / variant
    g18 = g18 or variant == 'priorities'
    build(dest, variant='direct', tools=True, compat=True, shortcuts=True, bulk=True,
          blank=True, sprite_groups=g18, palette=g18, reuse_priorities=g18,
          video='compact', options=bus.ALL, ppu=bus.COMPOSITION['compose'],
          scanlines='hybrid', simd='full', timing=bus.FAST, interpreter='batch',
          symbols=dest / 'named.wasm' if variant in ('release', 'split') else None,
          prepare_sources=None if variant == 'release' else partial(prepare, variant))


if __name__ == '__main__':
    for name in sys.argv[1:] or VARIANTS:
        if name not in VARIANTS and name != 'priorities':
            raise SystemExit(f'Unknown build {name}')
        compile_player(name)
