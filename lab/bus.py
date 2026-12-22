"""G3 through G9 hardware experiment configurations."""
import json
import subprocess
from . import dispatch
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


# Explicit operations build on the same -msimd128 target as auto.
SIMD = {
    'auto': (),
    'decode': ('DECODE',),
    'masks': ('MASKS',),
    'tiles': ('DECODE', 'MASKS'),
    'convert': ('CONVERT',),
    'blend': ('CONVERT', 'BLEND'),
    'echo': ('ECHO',),
    'full': ('DECODE', 'MASKS', 'CONVERT', 'BLEND', 'ECHO'),
}


# G8 repeats the G7 renderer with and without explicit vector FIR.
INTRINSICS = {**SIMD, 'graphics': tuple(k for k in SIMD['full'] if k != 'ECHO')}
SOUND = ('spc-edges', 'gauss', 'mix')
FAST = ('events', 'wai', *SOUND)
TIMING = {
    'stock': (None, ()),
    'hybrid': (None, ()),
    'full': ('full', ()),
    'graphics': ('graphics', ()),
    'events': ('full', ('events',)),
    'wai': ('full', ('events', 'wai')),
    'edges': ('full', ('spc-edges',)),
    'brr': ('full', ('brr',)),
    'gauss': ('full', ('gauss',)),
    'mix': ('full', ('mix',)),
    'sound': ('full', SOUND),
    'fast': ('full', FAST),
    'scalar-fast': (None, FAST),
}


INTERPRETERS = {
    'stock': (None, None), 'fast': ('full', None), 'scalar-fast': (None, None),
    **{key: ('full', key) for key in dispatch.VARIANTS},
    **{'scalar-' + key: (None, key) for key in ('unity', 'batch', 'loop')},
}


def matrix(build, stage):
    out = ROOT / 'build' / stage
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / 'matrix.json'
    manifest.unlink(missing_ok=True)
    rows = {}
    costs = {}
    if stage in ('g5', 'g6', 'g7', 'g8', 'g9'):
        names = {'g5': COMPOSITION, 'g6': RENDERERS,
                 'g7': ('stock', 'hybrid', *SIMD),
                 'g8': TIMING, 'g9': INTERPRETERS}[stage]
        configs = {k: VIDEO['stock' if k == 'stock' else 'burst-compact'] for k in names}
    elif stage == 'g4':
        configs = VIDEO
    else:
        configs = {k: (*v, 'stock') for k, v in MATRIX.items()}
    for name, (variant, options, output) in configs.items():
        ppu = COMPOSITION[name] if stage == 'g5' else ()
        scanlines = None
        guarded = False
        simd, timing = TIMING[name] if stage == 'g8' else (None, ())
        interpreter = None
        if stage == 'g9':
            simd, interpreter = INTERPRETERS[name]
            timing = FAST if name != 'stock' else ()
            costs[name] = {'generateMs': 0}
        if stage in ('g7', 'g8', 'g9') and name != 'stock':
            ppu = COMPOSITION['compose']
            scanlines = 'hybrid'
            if stage == 'g7' and name in SIMD:
                simd = name
        if stage == 'g6' and name != 'stock':
            ppu = COMPOSITION['cached' if name == 'row-cache' else 'compose']
            guarded = name == 'guarded'
            if name in SCANS:
                scanlines = name
            elif name == 'row-cache':
                scanlines = 'all'
        compiler, _ = build(out / name, lab=True, variant=variant, matrix=True,
                            options=options, video=output, ppu=ppu,
                            mode1=guarded, scanlines=scanlines, simd=simd, timing=timing,
                            interpreter=interpreter, costs=costs.get(name))
        rows[name] = dict(inspect(compiler, out / name / 'player.wasm'),
                          variant=variant, options=options)
        if stage != 'g3':
            rows[name]['video'] = output
        if stage in ('g5', 'g6', 'g7', 'g8', 'g9'):
            rows[name]['ppu'] = ppu
        if stage in ('g6', 'g7', 'g8', 'g9'):
            rows[name].update(mode1=guarded, scanlines=scanlines)
        if stage == 'g9':
            rows[name]['interpreter'] = interpreter
        if stage in ('g8', 'g9'):
            rows[name]['timing'] = timing
        if stage in ('g7', 'g8', 'g9'):
            rows[name]['simd'] = simd
            rows[name]['intrinsics'] = INTRINSICS[simd] if simd else ()
            if bool(rows[name]['vectorOps']) != bool(simd):
                raise RuntimeError(f'{name} produced unexpected SIMD instruction count')
    version = subprocess.check_output([compiler, '--version'], text=True).splitlines()[0]
    if costs:
        (out / 'costs.json').write_text(json.dumps(costs, indent=2) + '\n')
    manifest.write_text(json.dumps(dict(clang=version, variants=rows), indent=2) + '\n')
