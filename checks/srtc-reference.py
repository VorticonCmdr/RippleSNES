"""Compile two isolated Sharp clock oracles. Neither is linked into Wasm."""
import os
from pathlib import Path
import subprocess
from gsu_native import ROOT, REV

out = ROOT / 'build/g78'
out.mkdir(parents=True, exist_ok=True)
for name, path, revision in [('ares', 'build/g28/ares', REV),
                            ('snes9x', 'build/g31/snes9x', 'e466fef5b122825090097eb78370638d554fd492')]:
    src = ROOT / path
    if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != revision:
        raise ValueError(f'Unexpected {name} revision')
    includes = [src / 'nall', src / 'ares/sfc/coprocessor/sharprtc'] if name == 'ares' else [src]
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++20', '-O2', '-D'+name.upper(),
                    *['-isystem'+str(p) for p in includes], ROOT / 'checks/srtc-reference.cpp',
                    '-o', out / name], check=True)
