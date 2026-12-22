"""Exercise forced blank at each width, field and mode in the G15 renderer."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

with TemporaryDirectory() as tmp:
    work = Path(tmp)
    core, flags = prepare(work, compat=True, pages=True, shortcuts=True)
    for name in ('g14-snapshots', 'forced-blank'):
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{name}.patch'],
                       cwd=work, check=True)
    binary = work / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, ROOT / 'checks/blank.c', *sorted(core.glob('*.c')),
                    '-o', binary], check=True)
    subprocess.run([binary], check=True, timeout=30)
