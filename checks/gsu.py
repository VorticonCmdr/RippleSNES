"""Exercise both sides of the MARIO board in a temporary native core."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

with TemporaryDirectory() as tmp:
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=['g20-pointing', 'g22-mouse', 'g14-snapshots',
                                         'g26-devices', 'g27-board'])
    binary = Path(tmp) / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DGSU_BOARD', ROOT / 'checks/gsu.c',
                    ROOT / 'core/expansion.c', ROOT / 'core/gsu.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary], check=True, timeout=30)
