"""Check the exact CPU access trace, including reads crossing refresh and DMA."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare
from interpreter import cpu_programs, trace_cpu
from lab import reads


def capture(work, programs, variant):
    core, flags = prepare(work, compat=True, pages=True, shortcuts=True)
    flags.extend(['-DGROUPED', '-DEVENTS', '-DACCESS_TEST'])
    if variant != 'release':
        reads.prepare(variant, core)
    helper = 'trial_read' if variant != 'release' else None
    return trace_cpu(core, flags, programs, True, [ROOT / 'checks/shortcuts.c'], helper)


with TemporaryDirectory() as tmp:
    programs = cpu_programs()
    control = capture(Path(tmp) / 'release', programs, 'release')
    for name in reads.VARIANTS:
        if name in ('release', 'counts'):
            continue
        candidate = capture(Path(tmp) / name, programs, name)
        subprocess.run(['cmp', control, candidate], check=True)
        print(f'PASS {name} matched {control.stat().st_size:,} bytes of G18 CPU traces')
