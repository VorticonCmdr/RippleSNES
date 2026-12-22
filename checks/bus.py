"""Compare complete B-bus timestamp streams and memory observations with LakeSnes."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
FLAGS = ['-DBUS_MAP', '-DDMA_GUARD', '-DDMA_MASK', '-DDMA_SPAN']


def insert(path, target, added):
    src = path.read_text()
    assert src.count(target) == 1
    path.write_text(src.replace(target, target + added))


def capture(folder, name, patches, flags):
    work = folder / name
    core = work / 'snes'
    if flags is None:
        from compatibility import prepare
        core, flags = prepare(work, True, True, shortcuts=True, mapped_reads=True,
                              extra_patches=patches)
        if 'g26-devices' in patches:
            flags.extend(['-DCART_DEVICES', ROOT / 'core/expansion.c'])
    else:
        shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
        for patch in patches:
            subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{patch}.patch'],
                           cwd=work, check=True)
    insert(core / 'snes.c', 'uint8_t snes_readBBus(Snes* snes, uint8_t adr) {',
           '\n  observe(snes, adr, 256);')
    insert(core / 'snes.c', 'void snes_writeBBus(Snes* snes, uint8_t adr, uint8_t val) {',
           '\n  observe(snes, adr, val);')
    shutil.copy(ROOT / 'core/dma_span.h', core)
    insert(core / 'dma_span.h', 'if (n < 4) return 0;', '\n    accelerated += n;')
    sources = [p for p in sorted(core.glob('*.c')) if p.name != 'snes.c']
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/bus.c', *sources, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as f:
        subprocess.run([work / 'test'], stdout=f, check=True)
    return trace


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--g26', action='store_true', help='compare G25 and G26 bus and DMA traces')
g26 = parser.parse_args().g26
with TemporaryDirectory() as tmp:
    folder = Path(tmp)
    if g26:
        common = ['g20-pointing', 'g22-mouse', 'g14-snapshots']
        stock = capture(folder, 'g25', common, None)
        candidates = [('g26', [*common, 'g26-devices'], None)]
    else:
        stock = capture(folder, 'stock', [], [])
        candidates = [
            ('mapped', ['bus-dma'], FLAGS),
            ('events', ['0009-event-clock', 'bus-dma'], FLAGS),
            ('masked', ['bus-dma'], ['-DDMA_MASK']),
        ]
    for name, patches, flags in candidates:
        trace = capture(folder, name, patches, flags)
        subprocess.run(['cmp', stock, trace], check=True)
        print(f'PASS {name} matched {trace.stat().st_size:,} bytes', flush=True)
