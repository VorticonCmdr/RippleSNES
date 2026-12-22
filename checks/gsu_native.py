"""Build the native MARIO interpreter probes with optional ares comparison."""
import os
import subprocess

from compatibility import ROOT, prepare

REV = '99a40a48677075c4b6b120ef69c656fe48fbed98'


def build_probe(work, ares, *, timed, pixels=False, variants=False, batch=False, dsp1=False):
    patches = ['g20-pointing', 'g22-mouse', 'g14-snapshots', 'g26-devices', 'g27-board']
    if batch:
        patches.extend(['g34-wait', 'g32-region'])
    core, flags = prepare(work, True, True, shortcuts=True, mapped_reads=True, extra_patches=patches)
    if batch:
        flags.append('-DGSU_BATCH')
    flags += ['-O2', '-I', ROOT / 'core', '-I', core, '-DCART_DEVICES', '-DGSU_BOARD', '-DGSU_CPU']
    if variants:
        flags.append('-DGSU_VARIANTS')
    if timed:
        flags.append('-DGSU_TIMING')
    cc = os.environ.get('CC', 'cc')
    probe = 'gsu_timing.c' if timed else 'gsu_cpu.c'
    sources = [ROOT / 'checks' / probe, ROOT / 'core/expansion.c',
               ROOT / 'core/gsu_cpu.c', *sorted(core.glob('*.c'))]
    if dsp1:
        flags.extend(['-DDSP1_BOARD', '-DDSP1_PROTOCOL'])
        sources.extend([ROOT / 'core/dsp1.c', ROOT / 'core/dsp1_protocol.c'])
    if variants:
        sources.append(ROOT / 'checks/gsu_variants.c')
    if pixels:
        flags.append('-DGSU_PIXELS')
        sources += [ROOT / 'core/gsu_pixels.c', ROOT / 'checks/gsu_pixels.c']
    # Count completed instructions in native probes without adding player hooks.
    observed = ROOT / 'core/gsu.c'
    if timed:
        sources.append(observed)
        observed = ROOT / 'core/gsu_timing.c'
    subprocess.run([cc, *flags, '-Dgsu_step=observe', '-c', observed,
                    '-o', work / 'board.o'], check=True)
    sources.append(work / 'board.o')
    if ares:
        a = ares.resolve()
        if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=a, text=True).strip() != REV:
            raise SystemExit(f'Expected ares {REV}')
        subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', *flags,
                        '-isystem', a / 'nall', '-isystem', a / 'ares/component/processor/gsu',
                        '-isystem', a / 'ares/sfc/coprocessor/superfx',
                        '-c', ROOT / 'checks/gsu-ares.cpp', '-o', work / 'oracle.o'], check=True)
        sources += ['-DREFERENCE', work / 'oracle.o', '-lstdc++']
    binary = work / 'check'
    subprocess.run([cc, *flags, *sources, '-o', binary], check=True)
    return binary
