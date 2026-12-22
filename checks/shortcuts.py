"""Compare G13 CPU access traces to G12 with identical native build options."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare
from interpreter import cpu_programs, trace_cpu


def capture(work, programs, shortcuts):
    core, flags = prepare(work, compat=True, pages=True, shortcuts=shortcuts)
    flags.extend(['-DGROUPED', '-DEVENTS', '-DACCESS_TEST'])
    return trace_cpu(core, flags, programs, shortcuts, [ROOT / 'checks/shortcuts.c'])


with TemporaryDirectory() as tmp:
    programs = cpu_programs()
    control = capture(Path(tmp) / 'g12', programs, False)
    candidate = capture(Path(tmp) / 'g13', programs, True)
    subprocess.run(['cmp', control, candidate], check=True)
    print(f'PASS {control.stat().st_size:,} bytes of G12/G13 CPU and timing traces')
