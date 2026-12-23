"""Link only the test adapter to the pinned checkout from G31."""
import os
from pathlib import Path
import subprocess

source = Path('build/g31/snes9x')
revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source, text=True)
if revision.strip() != 'e466fef5b122825090097eb78370638d554fd492':
    raise SystemExit('See docs/g31.md for the pinned Snes9x revision')
Path('build/g107').mkdir(parents=True, exist_ok=True)
subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O2', '-fwrapv',
                '-I', source, 'checks/dsp4-reference.cpp', source / 'dsp4.cpp',
                '-o', 'build/g107/dsp4-reference'], check=True)
