"""Check the bounded G14 state writer against the original serializer."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

with TemporaryDirectory() as tmp:
    work = Path(tmp)
    core, flags = prepare(work, compat=True, pages=True, shortcuts=True)
    subprocess.run(['patch', '-s', '-p1', '-i', ROOT / 'patches/g14-snapshots.patch'],
                   cwd=work, check=True)
    binary = work / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, ROOT / 'checks/snapshots.c', *sorted(core.glob('*.c')),
                    '-o', binary], check=True)
    subprocess.run([binary], check=True, timeout=30)
