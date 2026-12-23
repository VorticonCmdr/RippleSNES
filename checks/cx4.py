"""Check the SNES-facing CX4 bus and optionally trace local startup."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare
from gsu_native import REV

parser = argparse.ArgumentParser()
parser.add_argument('--cpu', action='store_true')
parser.add_argument('--cache', action='store_true')
parser.add_argument('--timing', action='store_true')
parser.add_argument('--fast', action='store_true')
parser.add_argument('--dma', action='store_true')
parser.add_argument('--ares', type=Path)
parser.add_argument('--sanitize', action='store_true')
parser.add_argument('rom', nargs='?', type=Path)
args = parser.parse_args()
args.dma |= args.fast
args.timing |= args.dma
args.cache |= args.timing
with TemporaryDirectory() as tmp:
    patches = ['g20-pointing', 'g22-mouse', 'g14-snapshots', 'g26-devices', 'g27-board']
    if args.timing:
        patches.extend(['g34-wait', 'g32-region'])
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=patches)
    binary = Path(tmp) / 'check'
    if args.cache:
        from lab import cx4_table
        cx4_table.generate(core)
        flags.append('-DCX4_CACHE')
    if args.ares:
        a = args.ares.resolve()
        if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=a, text=True).strip() != REV:
            raise SystemExit(f'Expected ares {REV}')
        # The adapter imports nall and supplies the CPU aliases directly.
        (core / 'ares').mkdir()
        (core / 'ares/ares.hpp').touch()
        obj = Path(tmp) / 'oracle.o'
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', '-O2', '-I', ROOT / 'core',
                        '-I', core, *flags, '-DCART_DEVICES', '-DCX4_CPU',
                        '-isystem', a / 'nall', '-isystem', a / 'ares/component/processor/hg51b',
                        '-c', ROOT / 'checks/cx4-ares.cpp', '-o', obj], check=True)
        flags.extend(['-DREFERENCE', obj, '-lstdc++'])
    if args.cache:
        flags.append(ROOT / 'core/cx4_cache.c')
        if args.timing:
            flags.extend(['-DCX4_TIMING', '-DGSU_BATCH', '-DCLOCK_COMPARE',
                          ROOT / 'core/cx4_timing.c', ROOT / 'checks/cx4_timing.c'])
        else:
            flags.append(ROOT / 'checks/cx4_cache.c')
    if args.cpu or args.ares or args.cache:
        flags.extend(['-DCX4_CPU', ROOT / 'core/cx4_cpu.c', ROOT / 'checks/cx4_cpu.c'])
    if args.fast:
        flags.append('-DCX4_FAST')
    if args.dma:
        flags.extend(['-DCX4_DMA', ROOT / 'core/cx4_dma.c'])
    if args.sanitize:
        flags.extend(['-fsanitize=address,undefined', '-fno-sanitize-recover=all'])
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DCX4_BOARD', ROOT / 'checks/cx4.c',
                    ROOT / 'core/expansion.c', ROOT / 'core/cx4.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *([args.rom] if args.rom else [])], check=True, timeout=30)
