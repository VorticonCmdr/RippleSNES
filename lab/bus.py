"""G3 runs with the original renderer and clock to isolate bus changes."""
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


def matrix(build):
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = OUT / 'matrix.json'
    manifest.unlink(missing_ok=True)
    rows = {}
    for name, (variant, options) in MATRIX.items():
        compiler, _ = build(OUT / name, lab=True, variant=variant, matrix=True, options=options)
        rows[name] = dict(inspect(compiler, OUT / name / 'player.wasm'),
                          variant=variant, options=options)
    version = subprocess.check_output([compiler, '--version'], text=True).splitlines()[0]
    manifest.write_text(json.dumps(dict(clang=version, variants=rows), indent=2) + '\n')
