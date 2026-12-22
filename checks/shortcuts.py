"""Compare adjacent CPU access implementations with identical native build options."""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare
from interpreter import cpu_programs, trace_cpu


def capture(work, programs, shortcuts, mapped=False, edges=False):
    core, flags = prepare(work, compat=True, pages=True, shortcuts=shortcuts, mapped_reads=mapped)
    flags.extend(['-DGROUPED', '-DEVENTS', '-DACCESS_TEST'])
    if edges:
        flags.append('-DMAPPED_TEST')
    return trace_cpu(core, flags, programs, shortcuts, [ROOT / 'checks/shortcuts.c'],
                     'snes_readMapped' if mapped else None)


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--g19', action='store_true', help='compare G19 mapped reads against G18')
g19 = parser.parse_args().g19
with TemporaryDirectory() as tmp:
    programs = cpu_programs()
    control = capture(Path(tmp) / 'control', programs, g19, edges=g19)
    candidate = capture(Path(tmp) / 'candidate', programs, True, mapped=g19, edges=g19)
    subprocess.run(['cmp', control, candidate], check=True)
    label = 'G18/G19' if g19 else 'G12/G13'
    print(f'PASS {control.stat().st_size:,} bytes of {label} CPU and timing traces')
