"""Run generated comparisons against the pinned ares ARM core outside the player."""
import os
import sys
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from gsu_native import ROOT, REV

src = ROOT / 'build/g28/ares'
if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != REV:
    raise SystemExit('Expected pinned G28 ares checkout')
processor = src / 'ares/component/processor/arm7tdmi'
with TemporaryDirectory() as tmp:
    out = Path(tmp)
    (out / 'ares').mkdir()
    (out / 'ares/ares.hpp').touch()  # the test adapter provides processor aliases
    flags = ['-O1', '-I', ROOT / 'core', '-fsanitize=address,undefined', '-fno-sanitize-recover=all']
    objects = []
    for name in ['st018_bus','arm6']:
        obj = out / (name + '.o')
        subprocess.run([os.environ.get('CC','cc'), *flags, *(['-Dst018_read=checked_read', '-Dst018_write=checked_write'] if name == 'arm6' else []),
                        '-c', ROOT / ('core/' + name + '.c'),
                        '-o', obj], check=True)
        objects.append(obj)
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', *flags, '-I', out,
                    '-isystem', src / 'nall', '-isystem', processor, '-isystem', src / 'ares/sfc',
                    ROOT / 'checks/st018-ares.cpp', *objects, '-o', out / 'check'], check=True)
    subprocess.run([out / 'check', *sys.argv[1:]], check=True)
