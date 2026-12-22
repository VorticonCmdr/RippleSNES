"""G3 and G4 measure bus and output costs with the original renderer and clock."""
import json
import subprocess
from .compiler import inspect, ROOT

OUT = ROOT / 'build/g3'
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


def matrix(build, video=False):
    out = ROOT / 'build/g4' if video else OUT
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / 'matrix.json'
    manifest.unlink(missing_ok=True)
    rows = {}
    configs = VIDEO if video else {k: (*v, 'stock') for k, v in MATRIX.items()}
    for name, (variant, options, output) in configs.items():
        compiler, _ = build(out / name, lab=True, variant=variant, matrix=True,
                            options=options, video=output)
        rows[name] = dict(inspect(compiler, out / name / 'player.wasm'),
                          variant=variant, options=options)
        if video:
            rows[name]['video'] = output
    version = subprocess.check_output([compiler, '--version'], text=True).splitlines()[0]
    manifest.write_text(json.dumps(dict(clang=version, variants=rows), indent=2) + '\n')
