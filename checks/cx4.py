"""Check the SNES-facing CX4 bus and optionally trace local startup."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

with TemporaryDirectory() as tmp:
    patches = ['g20-pointing', 'g22-mouse', 'g14-snapshots', 'g26-devices', 'g27-board']
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=patches)
    binary = Path(tmp) / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DCX4_BOARD', ROOT / 'checks/cx4.c',
                    ROOT / 'core/expansion.c', ROOT / 'core/cx4.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *sys.argv[1:]], check=True, timeout=30)
