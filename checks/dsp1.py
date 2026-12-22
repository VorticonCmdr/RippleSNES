"""Build the mixed-device G35 native test. Optionally trace the first DSP-1 handoff."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT, prepare

parser = argparse.ArgumentParser()
parser.add_argument('kart', nargs='?', type=Path, help='local Super Mario Kart USA cartridge')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    core, flags = prepare(work, True, True, shortcuts=True, mapped_reads=True,
                          extra_patches=['g20-pointing', 'g22-mouse', 'g14-snapshots',
                                         'g26-devices', 'g27-board', 'g34-wait', 'g32-region'])
    binary = work / 'check'
    sources = ['expansion.c', 'gsu.c', 'gsu_cpu.c', 'gsu_timing.c', 'gsu_pixels.c', 'dsp1.c']
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-I', ROOT / 'core', '-I', core,
                    *flags, '-DCART_DEVICES', '-DGSU_BOARD', '-DGSU_CPU', '-DGSU_TIMING',
                    '-DGSU_PIXELS', '-DGSU_VARIANTS', '-DGSU_BATCH', '-DDSP1_BOARD',
                    ROOT / 'checks/dsp1.c', *(ROOT / 'core' / name for name in sources),
                    *sorted(core.glob('*.c')), '-o', binary], check=True)
    subprocess.run([binary, *([args.kart] if args.kart else [])], check=True, timeout=60)
