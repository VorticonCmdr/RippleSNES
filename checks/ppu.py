"""Differential PPU scanlines against unpatched LakeSnes."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
FLAGS = ['-DBRIGHTNESS_TABLE', '-DWINDOW_SPANS', '-DACTIVE_LAYERS', '-DSPRITE_LISTS']


def capture(folder, name, patches, flags):
    work = folder / name
    core = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
    for patch in patches:
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{patch}.patch'],
                       cwd=work, check=True)
    if any(flag.startswith('-DSCAN_MODES=') for flag in flags):
        # Observe the actual row handed to the compositor in this test only.
        path = core / 'ppu.c'
        src = path.read_text()
        call = 'scan_render(ppu, line, &colors);'
        assert src.count(call) == 1
        hook = 'capture_row(colors.main, ppu->cache.needSub ? colors.sub : NULL);'
        path.write_text(src.replace(call, call + '\n    ' + hook))
    sources = [p for p in sorted(core.glob('*.c')) if p.name != 'ppu.c']
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/ppu.c', *sources, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as f:
        subprocess.run([work / 'test'], stdout=f, check=True)
    return trace


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--g6', action='store_true')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    folder = Path(tmp)
    trace_flags = ['-DCHECK_SCREENS'] if args.g6 else []
    stock = capture(folder, 'stock', [], trace_flags)
    patches = ['rgba', 'composition']
    configs = [
        ('tiles', [], ['-DTILE_ROWS']),
        ('compose', [], FLAGS),
        ('cached', [], FLAGS + ['-DTILE_ROWS']),
        ('mode1-cached', ['0008-mode1'], FLAGS + ['-DTILE_ROWS']),
    ]
    if args.g6:
        configs = [
            (name, ['0008-mode1'], [*FLAGS, f'-DSCAN_MODES={mask}', *extra])
            for name, mask, extra in [
                ('basic', 3, []), ('offset', 31, []), ('hires', 127, []),
                ('all', 255, []), ('row-cache', 255, ['-DTILE_ROWS']),
                ('hybrid', 255, ['-DSCAN_HYBRID']),
            ]
        ]
    for name, extra, flags in configs:
        trace = capture(folder, name, extra + patches, ['-DVIDEO_RGBA', *trace_flags, *flags])
        subprocess.run(['cmp', stock, trace], check=True)
        print(f'PASS {name} matched {trace.stat().st_size:,} bytes', flush=True)
