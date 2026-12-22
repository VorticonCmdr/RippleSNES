"""Differential PPU scanlines against unpatched LakeSnes."""
from pathlib import Path
import os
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
    sources = [p for p in sorted(core.glob('*.c')) if p.name != 'ppu.c']
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/ppu.c', *sources, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as f:
        subprocess.run([work / 'test'], stdout=f, check=True)
    return trace


with TemporaryDirectory() as tmp:
    folder = Path(tmp)
    stock = capture(folder, 'stock', [], [])
    patches = ['rgba', 'composition']
    for name, extra, flags in [
        ('tiles', [], ['-DTILE_ROWS']),
        ('compose', [], FLAGS),
        ('cached', [], FLAGS + ['-DTILE_ROWS']),
        ('mode1-cached', ['0008-mode1'], FLAGS + ['-DTILE_ROWS']),
    ]:
        trace = capture(folder, name, extra + patches, ['-DVIDEO_RGBA', *flags])
        subprocess.run(['cmp', stock, trace], check=True)
        print(f'PASS {name} matched {trace.stat().st_size:,} bytes', flush=True)
