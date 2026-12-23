"""Compile a test-only ares decoder. Use the same checkout as G28."""
import os
import subprocess
from gsu_native import ROOT, REV

src = ROOT / 'build/g28/ares'
if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != REV:
    raise SystemExit('Expected pinned G28 ares checkout')
out = ROOT / 'build/g62'
out.mkdir(parents=True, exist_ok=True)
subprocess.run([os.environ.get('CXX', 'c++'), '-O2', '-std=c++20',
                '-isystem', src / 'nall', '-isystem', src / 'ares/sfc/coprocessor/sdd1',
                ROOT / 'checks/sdd1-ares.cpp', '-o', out / 'reference'], check=True)
