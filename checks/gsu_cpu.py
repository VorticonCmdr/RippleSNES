"""Functional instruction checks, optional ares comparison and local ROM probe."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

REV = '99a40a48677075c4b6b120ef69c656fe48fbed98'
parser = argparse.ArgumentParser()
parser.add_argument('--ares', type=Path, help='local ares source checkout')
parser.add_argument('--rom', type=Path, help='optional local MARIO cartridge')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    core, flags = prepare(work, True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=['g20-pointing', 'g22-mouse', 'g14-snapshots',
                                         'g26-devices', 'g27-board'])
    flags += ['-O2', '-I', ROOT / 'core', '-I', core, '-DCART_DEVICES', '-DGSU_BOARD', '-DGSU_CPU']
    cc = os.environ.get('CC', 'cc')
    sources = [ROOT / 'checks/gsu_cpu.c', ROOT / 'core/expansion.c',
               ROOT / 'core/gsu_cpu.c', *sorted(core.glob('*.c'))]
    # Count completed instructions in native probes without adding player hooks.
    subprocess.run([cc, *flags, '-Dgsu_step=observe', '-c', ROOT / 'core/gsu.c',
                    '-o', work / 'board.o'], check=True)
    sources.append(work / 'board.o')
    if args.ares:
        a = args.ares.resolve()
        if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=a, text=True).strip() != REV:
            raise SystemExit(f'Expected ares {REV}')
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', *flags,
                        '-isystem', a / 'nall', '-isystem', a / 'ares/component/processor/gsu',
                        '-isystem', a / 'ares/sfc/coprocessor/superfx',
                        '-c', ROOT / 'checks/gsu-ares.cpp', '-o', work / 'oracle.o'], check=True)
        sources += ['-DREFERENCE', work / 'oracle.o', '-lstdc++']
    binary = work / 'check'
    subprocess.run([cc, *flags, *sources, '-o', binary], check=True)
    trace = work / 'trace'
    subprocess.run([binary, trace, *([args.rom] if args.rom else [])], check=True, timeout=60)
    digest = hashlib.sha256(trace.read_bytes()).hexdigest()
    print('GSU trace', digest)
    if digest != '1c581e9a240bfcc265330cf8396df8b7f5545a975db52de2f53ddfc83f3f158c':
        raise SystemExit('GSU results differ from the pinned ares comparison')
