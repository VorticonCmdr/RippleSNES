"""Compare CPU registers and timestamped bus accesses with unmodified LakeSnes."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lab import dispatch


def capture(folder, variant, programs):
    work = folder / variant
    core = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
    flags = []
    if variant != 'stock':
        for patch in ('0009-event-clock', 'direct-cpu', 'wai'):
            subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{patch}.patch'],
                           cwd=work, check=True)
        dispatch.apply(core, variant)
        flags.append('-DEVENTS')
        if variant in ('decoded', 'block'):
            # Count hits in the temporary native core only. Never instrument timed modules.
            header = (ROOT / 'core/decoded.h').read_text()
            header = header.replace('    unsigned address', '    ++lookups;\n    unsigned address')
            header = header.replace('        *slot =', '        ++misses;\n        *slot =')
            (core / 'decoded.h').write_text('extern unsigned lookups, misses;\n' + header)
            flags.append('-DCACHED')
        if variant in dispatch.GROUPED:
            flags.append('-DGROUPED')
    return trace_cpu(core, flags, programs)


def trace_cpu(core, flags, programs, shortcuts=False, extra=(), read_helper=None):
    work = core.parent
    path = core / 'snes.c'
    before, calls = path.read_text().split('void snes_cpuIdle(void* mem, bool waiting) {')
    idle = 'snes_cpuCycles(snes, 6);' if shortcuts else 'snes_runCycles(snes, 6);'
    read = 'snes_readBus(snes, adr);' if shortcuts else 'snes_read(snes, adr);'
    if read_helper:
        read = read_helper + '(snes, adr);'
    calls = calls.replace(idle, idle + '\n  observe(snes, 0, 0, waiting);', 1)
    calls = calls.replace('return ' + read, 'uint8_t val = ' + read +
                          '\n  observe(snes, 1, adr, val);\n  return val;', 1)
    calls = calls.replace('  snes_write(snes, adr, val);',
                          '  snes_write(snes, adr, val);\n  observe(snes, 2, adr, val);', 1)
    assert calls.count('observe(') == 3
    path.write_text(before + 'void observe(Snes*, unsigned, unsigned, unsigned);\n'
                    + 'void snes_cpuIdle(void* mem, bool waiting) {' + calls)
    sources = sorted(core.glob('*.c'))
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/interpreter.c', *extra, *sources, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as stream:
        subprocess.run([work / 'test'], input=programs, stdout=stream, check=True)
    return trace


def cpu_programs():
    return subprocess.check_output(['node', '--input-type=module', '-e', """
        import { cpuLoop, ramCode } from './lab/cpu.js'
        process.stdout.write(Buffer.concat([cpuLoop(), ramCode()]))
    """], cwd=ROOT)


if __name__ == '__main__':
    with TemporaryDirectory() as tmp:
        programs = cpu_programs()
        folder = Path(tmp)
        stock = capture(folder, 'stock', programs)
        for variant in dispatch.VARIANTS:
            candidate = capture(folder, variant, programs)
            subprocess.run(['cmp', stock, candidate], check=True)
            print(f'PASS {variant} {stock.stat().st_size:,} bytes', flush=True)
