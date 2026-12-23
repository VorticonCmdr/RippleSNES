"""Compare the C interpreter with the pinned, test-only ares processor."""
import os
import sys
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path
from gsu_native import ROOT, REV

src = ROOT / 'build/g28/ares'
if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != REV:
    raise SystemExit('Expected pinned G28 ares checkout')
processor = src / 'ares/component/processor/upd96050'
with TemporaryDirectory() as tmp:
    out = Path(tmp)
    # Supply the processor aliases without linking the rest of the emulator.
    power = (processor / 'upd96050.cpp').read_text().split('auto uPD96050::power()', 1)[1]
    (out / 'power.hpp').write_text('auto uPD96050::power()' + power)
    flags = ['-O2', '-I', ROOT / 'core', '-fsanitize=address,undefined', '-fno-sanitize-recover=all']
    subprocess.run([os.environ.get('CC','cc'), *flags, '-c', ROOT / 'core/upd96050.c',
                    '-o', out / 'cpu.o'], check=True)
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', *flags, '-I', out,
                    '-isystem', src / 'nall', '-isystem', processor,
                    ROOT / 'checks/st011-ares.cpp', out / 'cpu.o', '-o', out / 'check'], check=True)
    subprocess.run([out / 'check', *sys.argv[1:]], check=True)
