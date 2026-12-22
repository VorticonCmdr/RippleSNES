"""G3 through G6 compare bus, output and composition costs with the original clock."""
import json
import subprocess
from .compiler import inspect, ROOT

FLAGS = {'bus': 'BUS_MAP', 'guard': 'DMA_GUARD', 'masks': 'DMA_MASK', 'span': 'DMA_SPAN'}
DMA = ('guard', 'masks')
ALL = ('bus', *DMA, 'span')
MATRIX = {
    'stock': ('stock', ()),
    'direct': ('direct', ()),
    'bus': ('stock', ('bus',)),
    'guard': ('stock', ('guard',)),
    'masks': ('stock', ('masks',)),
    'dma': ('stock', DMA),
    'bus-dma': ('stock', ('bus', *DMA)),
    'burst': ('stock', ALL),
    'direct-bus': ('direct', ('bus',)),
    'direct-burst': ('direct', ALL),
}


VIDEO = {
    'stock': ('stock', (), 'stock'),
    'rgba': ('stock', (), 'rgba'),
    'compact': ('stock', (), 'compact'),
    'direct-burst': ('direct', ALL, 'stock'),
    'burst-rgba': ('direct', ALL, 'rgba'),
    'burst-compact': ('direct', ALL, 'compact'),
}


PPU_FLAGS = {'tiles': 'TILE_ROWS', 'brightness': 'BRIGHTNESS_TABLE', 'windows': 'WINDOW_SPANS',
             'layers': 'ACTIVE_LAYERS', 'sprites': 'SPRITE_LISTS'}
COMPOSITION = {
    'stock': (),
    'burst-compact': (),
    **{key: (key,) for key in PPU_FLAGS},
    'compose': ('brightness', 'windows', 'layers', 'sprites'),
    'cached': tuple(PPU_FLAGS),
}


# Cumulative BGMODE bits. Disabled modes retain the generic compositor.
SCANS = {'basic': 0x03, 'offset': 0x1f, 'hires': 0x7f, 'all': 0xff, 'hybrid': 0xff}
RENDERERS = ('stock', 'compose', 'guarded', *SCANS, 'row-cache')


def matrix(build, stage):
    out = ROOT / 'build' / stage
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / 'matrix.json'
    manifest.unlink(missing_ok=True)
    rows = {}
    if stage in ('g5', 'g6'):
        names = RENDERERS if stage == 'g6' else COMPOSITION
        configs = {k: VIDEO['stock' if k == 'stock' else 'burst-compact'] for k in names}
    elif stage == 'g4':
        configs = VIDEO
    else:
        configs = {k: (*v, 'stock') for k, v in MATRIX.items()}
    for name, (variant, options, output) in configs.items():
        ppu = COMPOSITION[name] if stage == 'g5' else ()
        scanlines = None
        guarded = False
        if stage == 'g6' and name != 'stock':
            ppu = COMPOSITION['cached' if name == 'row-cache' else 'compose']
            guarded = name == 'guarded'
            if name in SCANS:
                scanlines = name
            elif name == 'row-cache':
                scanlines = 'all'
        compiler, _ = build(out / name, lab=True, variant=variant, matrix=True,
                            options=options, video=output, ppu=ppu,
                            mode1=guarded, scanlines=scanlines)
        rows[name] = dict(inspect(compiler, out / name / 'player.wasm'),
                          variant=variant, options=options)
        if stage != 'g3':
            rows[name]['video'] = output
        if stage in ('g5', 'g6'):
            rows[name]['ppu'] = ppu
        if stage == 'g6':
            rows[name].update(mode1=guarded, scanlines=scanlines)
    version = subprocess.check_output([compiler, '--version'], text=True).splitlines()[0]
    manifest.write_text(json.dumps(dict(clang=version, variants=rows), indent=2) + '\n')
