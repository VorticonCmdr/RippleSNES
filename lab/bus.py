"""G3 through G5 compare bus, output and composition costs with the original clock."""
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


def matrix(build, stage):
    out = ROOT / 'build' / stage
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / 'matrix.json'
    manifest.unlink(missing_ok=True)
    rows = {}
    if stage == 'g5':
        configs = {k: VIDEO['stock' if k == 'stock' else 'burst-compact'] for k in COMPOSITION}
    elif stage == 'g4':
        configs = VIDEO
    else:
        configs = {k: (*v, 'stock') for k, v in MATRIX.items()}
    for name, (variant, options, output) in configs.items():
        ppu = COMPOSITION[name] if stage == 'g5' else ()
        compiler, _ = build(out / name, lab=True, variant=variant, matrix=True,
                            options=options, video=output, ppu=ppu)
        rows[name] = dict(inspect(compiler, out / name / 'player.wasm'),
                          variant=variant, options=options)
        if stage != 'g3':
            rows[name]['video'] = output
        if stage == 'g5':
            rows[name]['ppu'] = ppu
    version = subprocess.check_output([compiler, '--version'], text=True).splitlines()[0]
    manifest.write_text(json.dumps(dict(clang=version, variants=rows), indent=2) + '\n')
