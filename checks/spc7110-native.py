"""Exercise cartridge events at master-clock boundaries."""
import os
import sys
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

with TemporaryDirectory() as tmp:
    patches = ['g20-pointing', 'g22-mouse', 'g14-snapshots', 'g26-devices', 'g27-board',
               'g44-cpu', 'g34-wait', 'g32-region', 'g45-bus', 'g46-vectors', 'g49-characters',
               'g61-header', 'g63-sdd1-dma', 'g66-state-words']
    version = int(sys.argv[1])
    if version >= 93:
        patches.append('g93-scope')
    if version >= 94:
        patches.append('g94-scope')
    if version >= 97:
        patches.append('g97-scope')
    if version >= 145:
        patches.append('g150-receiver')
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=patches)
    flags += ['-D' + flag for flag in (
        'GSU_BATCH CLOCK_COMPARE SA1_CPU SA1_TIMING SA1_BOARD SA1_IRQ SA1_MATH SA1_DMA '
        'SA1_CHARS SA1_FAST_BUS CART_DEVICES SDD1_BOARD SDD1_DMA SDD1_STREAM').split()]
    flags.extend(['-DSDD1_PAGES', f'-DSPC7110={version}'])
    binary = Path(tmp) / 'check'
    sources = ['expansion', 'sa1', 'sa1_cpu', 'sa1_irq', 'sa1_timing', 'sa1_math',
               'sa1_dma', 'sa1_chars', 'sdd1', 'sdd1_decode', 'sdd1_dma', 'sdd1_state']
    sources.extend(['spc7110', 'spc7110_data', 'spc7110_math'])
    if version >= 72:
        sources.extend(['spc7110_decode', 'spc7110_dcu'])
    if version >= 73:
        sources.append('spc7110_rtc')
    if version >= 75:
        sources.append('spc7110_state')
    sharp = version >= 79
    if sharp:
        flags.append(f'-DSRTC={version}')
        sources.append('srtc')
    if version >= 84:
        flags.append(f'-DDSP2={version}')
        sources.append('dsp2')
    if version >= 90:
        flags.append(f'-DOBC1={version}')
        sources.append('obc1')
    if version >= 101:
        sys.path.insert(0, str(ROOT))
        from lab import st010_tables
        st010_tables.generate(core)
    if version >= 99:
        flags.append(f'-DST010={version}')
        sources.append('st010')
    if version >= 106:
        flags.append(f'-DDSP4_STAGE={version}')
        sources.append('dsp4')
    if version >= 115:
        flags.append(f'-DDSP3_STAGE={version}')
        sources.append('dsp3')
    if version >= 125:
        flags.append(f'-DST011_STAGE={version}')
        sources.append('st011')
        if version >= 126:
            sources.append('upd96050')
    if version >= 140:
        flags.append(f'-DST018_STAGE={version}')
        sources.extend(['st018', 'st018_bus', 'arm6'])
    if version >= 145:
        flags.append(f'-DBSX_STAGE={version}')
        sources.append('bsx')
    test = 'bsx' if version >= 145 else 'st018' if version >= 140 else 'st011' if version >= 125 else 'dsp3' if version >= 115 else 'dsp4' if version >= 106 else 'st010' if version >= 99 else 'obc1' if version >= 90 else 'dsp2' if version >= 84 else 'srtc' if sharp else 'spc7110'
    if 92 <= version < 99:
        script = "import {objects} from './checks/obc1-scene.js';process.stdout.write(objects())"
        fixture = subprocess.check_output(['node','--input-type=module','-e',script],cwd=ROOT)
    else:
        fixture = b''
    results = []
    for span in ([True, False] if version >= 72 else [True]):
        if not span:
            flags.remove('-DDMA_SPAN')
        subprocess.run([os.environ.get('CC', 'cc'), '-O1', '-I', ROOT / 'core', '-I', core,
                        '-fsanitize=address,undefined', '-fno-sanitize-recover=all', *flags,
                        ROOT / f'checks/{test}-native.c', *(ROOT / f'core/{n}.c' for n in sources),
                        *sorted(core.glob('*.c')), '-o', binary], check=True)
        results.append(subprocess.check_output([binary], input=fixture, timeout=30))
    assert results[0] == results[-1]
    print(results[0].decode(), end='')
