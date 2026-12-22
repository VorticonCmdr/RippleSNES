"""Functional instruction checks, optional ares comparison and local ROM probe."""
import argparse
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from gsu_native import build_probe

parser = argparse.ArgumentParser()
parser.add_argument('--ares', type=Path, help='local ares source checkout')
parser.add_argument('--rom', type=Path, help='optional local MARIO cartridge')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    binary = build_probe(work, args.ares, timed=False)
    trace = work / 'trace'
    subprocess.run([binary, trace, *([args.rom] if args.rom else [])], check=True, timeout=60)
    digest = hashlib.sha256(trace.read_bytes()).hexdigest()
    print('GSU trace', digest)
    if digest != '1c581e9a240bfcc265330cf8396df8b7f5545a975db52de2f53ddfc83f3f158c':
        raise SystemExit('GSU results differ from the pinned ares comparison')
