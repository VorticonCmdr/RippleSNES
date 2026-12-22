"""Check the SNES-facing SA-1 bus and optionally trace a local reset release."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

parser = argparse.ArgumentParser()
parser.add_argument('rom', nargs='?', type=Path)
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=['g20-pointing', 'g22-mouse', 'g14-snapshots',
                                         'g26-devices', 'g27-board'])
    binary = Path(tmp) / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DSA1_BOARD', ROOT / 'checks/sa1.c',
                    ROOT / 'core/expansion.c', ROOT / 'core/sa1.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *([args.rom] if args.rom else [])], check=True, timeout=30)
