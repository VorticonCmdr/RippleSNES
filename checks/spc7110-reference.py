"""Compile the external software reference into an isolated native tool."""
import os
import subprocess
from gsu_native import ROOT, REV

src = ROOT / 'build/g28/ares'
if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != REV:
    raise SystemExit('Expected pinned G28 ares checkout')
out = ROOT / 'build/g69'
out.mkdir(parents=True, exist_ok=True)
subprocess.run([os.environ.get('CXX', 'c++'), '-O2', '-std=c++20',
                '-isystem', src / 'nall', '-isystem', src / 'ares/sfc/coprocessor/spc7110',
                ROOT / 'checks/spc7110-ares.cpp', '-o', out / 'reference'], check=True)
if (src / 'ares/sfc/coprocessor/epsonrtc/epsonrtc.cpp').exists():
    subprocess.run([os.environ.get('CXX', 'c++'), '-O2', '-std=c++20',
                    '-isystem', src / 'nall', '-isystem', src / 'ares/sfc/coprocessor/epsonrtc',
                    ROOT / 'checks/spc7110-epson.cpp', '-o', out / 'rtc'], check=True)
