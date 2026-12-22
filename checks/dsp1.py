"""Build the mixed-device DSP-1 native test. Optionally trace the first DSP-1 handoff."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

parser = argparse.ArgumentParser()
parser.add_argument('--pages', action='store_true', help='verify G42 DSP-1 ROM pages')
parser.add_argument('--integration', action='store_true', help='include G40 raster synchronization')
parser.add_argument('--projection', action='store_true', help='include G39 camera and raster commands')
parser.add_argument('--transforms', action='store_true', help='include G38 coordinate transforms')
parser.add_argument('--math', action='store_true', help='include G37 fixed-point commands')
parser.add_argument('--protocol', action='store_true', help='run G36 transfer and timing tests')
parser.add_argument('--reference', type=Path, help='optional pinned Snes9x source tree')
parser.add_argument('kart', nargs='?', type=Path, help='local Super Mario Kart USA cartridge')
args = parser.parse_args()
if args.pages:
    args.integration = True
if args.integration:
    args.projection = True
if args.projection:
    args.transforms = True
if args.transforms:
    args.math = True
if args.math:
    args.protocol = True
if args.reference and not args.protocol:
    parser.error('--reference requires --protocol')
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    core, flags = prepare(work, True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=['g20-pointing', 'g22-mouse', 'g14-snapshots',
                                         'g26-devices', 'g27-board', 'g34-wait', 'g32-region'])
    binary = work / 'check'
    sources = ['expansion.c', 'gsu.c', 'gsu_cpu.c', 'gsu_timing.c', 'gsu_pixels.c', 'dsp1.c']
    if args.protocol:
        flags.extend(['-DDSP1_PROTOCOL', ROOT / 'checks/dsp1_protocol.c'])
        sources.append('dsp1_protocol.c')
    if args.math:
        from lab import dsp1_tables
        dsp1_tables.generate(core)
        flags.append('-DDSP1_MATH')
        sources.append('dsp1_math.c')
    if args.transforms:
        flags.append('-DDSP1_TRANSFORMS')
        sources.append('dsp1_transform.c')
    if args.pages:
        flags.extend(['-DDSP1_ROM_PAGES', '-DGSU_DIRECT_SYNC'])
    if args.integration:
        flags.append('-DDSP1_SYNC_ROW')
    if args.projection:
        flags.append('-DDSP1_PROJECTION')
        sources.append('dsp1_projection.c')
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DGSU_BOARD', '-DGSU_CPU', '-DGSU_TIMING',
                    '-DGSU_PIXELS', '-DGSU_VARIANTS', '-DGSU_BATCH', '-DDSP1_BOARD',
                    ROOT / 'checks/dsp1.c', *(ROOT / 'core' / name for name in sources),
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *([args.kart] if args.kart else [])], check=True, timeout=60)

    if args.protocol:
        from dsp1_timing import compare
        compare(binary, work, args.reference, args.math, args.transforms, args.projection)
