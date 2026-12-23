"""Link only the test adapter to the pinned checkout from G31."""
import os
from pathlib import Path
import subprocess

source = Path('build/g31/snes9x')
revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source, text=True)
if revision.strip() != 'e466fef5b122825090097eb78370638d554fd492':
    raise SystemExit('See docs/g31.md for the pinned Snes9x revision')
Path('build/g101').mkdir(parents=True, exist_ok=True)
subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O2', '-fwrapv',
                '-I', source, 'checks/st010-reference.cpp', source / 'seta010.cpp',
                '-o', 'build/g101/st010-reference'], check=True)
