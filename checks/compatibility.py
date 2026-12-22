"""Reproduce the pinned discrepancies and test both G12 memory decoders."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lab import bus, dispatch


def prepare(work, compat, pages, shortcuts=False, mapped_reads=False, extra_patches=()):
    core = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
    patches = ['0001-loader', '0008-mode1', '0009-event-clock', 'direct-cpu',
               'direct-spc', 'bus-dma', 'rgba', 'composition', 'wai', *bus.SOUND]
    flags = ['VIDEO_RGBA', 'VIDEO_COMPACT', 'SCAN_HYBRID', f"SCAN_MODES={bus.SCANS['hybrid']}"]
    flags.extend(bus.PPU_FLAGS[k] for k in bus.COMPOSITION['compose'])
    if pages:
        flags.extend(bus.FLAGS[k] for k in bus.ALL)
    if compat:
        patches.extend(['g12-cpu', 'g12-ports', 'g12-boards'])
        flags.append('G12_COMPAT')
    if shortcuts:
        patches.append('g13-access')
    if mapped_reads:
        patches.append('g19-mapped-read')
    for name in [*patches, *extra_patches]:
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{name}.patch'],
                       cwd=work, check=True)
    dispatch.apply(core, 'batch')
    return core, ['-D' + flag for flag in flags]


def check(work, compat, pages):
    core, flags = prepare(work, compat, pages)
    binary = work / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, ROOT / 'checks/compatibility.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary], check=True, timeout=30)


if __name__ == '__main__':
    with TemporaryDirectory() as tmp:
        for name, compat, pages in [('G11', False, True), ('G12-direct', True, False),
                                    ('G12-pages', True, True)]:
            print(name, flush=True)
            check(Path(tmp) / name, compat, pages)
