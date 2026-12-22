"""Compare frame waits, APU bus edges, DSP samples and clock phase."""
from pathlib import Path
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


def capture(folder, name, patches):
    work = folder / name
    core = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
    for patch in patches:
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{patch}.patch'],
                       cwd=work, check=True)
    flags = ['-DBATCH_WAI'] if 'wai' in patches else []
    sources = [p for p in sorted(core.glob('*.c')) if p.name != 'snes.c']
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/timing.c', *sources, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as f:
        subprocess.run([work / 'test'], stdout=f, check=True)
    return trace


with TemporaryDirectory() as tmp:
    folder = Path(tmp)
    stock = capture(folder, 'stock', [])
    candidate = capture(folder, 'candidate', ['0009-event-clock', 'wai', 'spc-edges',
                                               'gauss', 'mix', 'brr'])
    subprocess.run(['cmp', stock, candidate], check=True)
    print(f'PASS {stock.stat().st_size:,} bytes of wake, port, timer, DSP and frame traces')
