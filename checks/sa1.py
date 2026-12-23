"""Check the SNES-facing SA-1 bus and optionally trace a local reset release."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

parser = argparse.ArgumentParser()
parser.add_argument('--cpu', action='store_true', help='include the private CPU and access traces')
parser.add_argument('--timing', action='store_true', help='run shared-clock and contention tests')
parser.add_argument('--irq', action='store_true', help='include interrupts and timers')
parser.add_argument('--math', action='store_true', help='include arithmetic and bitstream tests')
parser.add_argument('--dma', action='store_true', help='include normal cartridge DMA')
parser.add_argument('--fast', action='store_true', help='include G52 fast SA-1 reads and synchronization')
parser.add_argument('--chars', action='store_true', help='include both character conversion modes')
parser.add_argument('rom', nargs='?', type=Path)
args = parser.parse_args()
args.chars |= args.fast
args.dma |= args.chars
args.math |= args.dma
args.irq |= args.math
args.timing |= args.irq
with TemporaryDirectory() as tmp:
    patches = ['g20-pointing', 'g22-mouse', 'g14-snapshots', 'g26-devices', 'g27-board']
    if args.cpu or args.timing:
        patches.append('g44-cpu')
    if args.timing:
        patches.extend(['g34-wait', 'g32-region', 'g45-bus'])
    if args.irq:
        patches.append('g46-vectors')
    if args.chars:
        patches.append('g49-characters')
    core, flags = prepare(Path(tmp), True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=patches)
    if args.cpu or args.timing:
        flags.extend(['-DSA1_CPU', ROOT / 'core/sa1_cpu.c'])
    if args.timing:
        flags.extend(['-DGSU_BATCH', '-DCLOCK_COMPARE', '-DSA1_TIMING', '-DSA1_TIMING_TRACE',
                      ROOT / 'core/sa1_timing.c', ROOT / 'checks/sa1_timing.c'])
    elif args.cpu:
        flags.append(ROOT / 'checks/sa1_cpu.c')
    if args.irq:
        flags.extend(['-DSA1_IRQ', ROOT / 'core/sa1_irq.c'])
    if args.math:
        flags.extend(['-DSA1_MATH', ROOT / 'core/sa1_math.c'])
    if args.dma:
        flags.extend(['-DSA1_DMA', ROOT / 'core/sa1_dma.c'])
    if args.chars:
        flags.extend(['-DSA1_CHARS', ROOT / 'core/sa1_chars.c'])
    if args.fast:
        flags.append('-DSA1_FAST_BUS')
    binary = Path(tmp) / 'check'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DSA1_BOARD', ROOT / 'checks/sa1.c',
                    ROOT / 'core/expansion.c', ROOT / 'core/sa1.c',
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *([args.rom] if args.rom else [])], check=True, timeout=30)
