"""Build a test-only trace adapter from the pinned G31 Snes9x sources."""
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
src = ROOT / 'build/g31/snes9x'
out = ROOT / 'build/g50'
out.mkdir(parents=True, exist_ok=True)
revision = 'e466fef5b122825090097eb78370638d554fd492'
if subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=src, text=True).strip() != revision:
    raise ValueError('Expected the G31 reference revision')


def insert(path, anchor, code):
    source = path.read_bytes()
    if source.count(anchor.encode()) != 1:
        raise ValueError(f'Unexpected {path.name} at {anchor}')
    path.write_bytes(source.replace(anchor.encode(), (anchor + '\n' + code).encode()))


with TemporaryDirectory() as tmp:
    work = Path(tmp)
    archive = work / 'source.tar'
    subprocess.run(['git', 'archive', '-o', archive, revision], check=True, cwd=src)
    subprocess.run(['tar', '-xf', archive], check=True, cwd=work)
    shutil.copyfile(ROOT / 'checks/kirby-trace.h', work / 'kirby-trace.h')
    lib = work / 'libretro'
    for name in ['sa1.cpp', 'ppu.cpp', 'getset.h', 'libretro/libretro.cpp']:
        path = work / name
        include = '../kirby-trace.h' if name.startswith('libretro') else 'kirby-trace.h'
        path.write_bytes(f'#include "{include}"\nextern KirbyTrace kirby;\n'.encode() + path.read_bytes())
    with (work / 'sa1.cpp').open('a') as f:
        f.write('\nKirbyTrace kirby;\n')
    insert(work / 'sa1.cpp', 'void S9xSetSA1 (uint8 byte, uint32 address)\n{',
           '    kirby_reg(&kirby, address, byte);')
    insert(work / 'sa1.cpp', 'void S9xSA1SetByte (uint8 byte, uint32 address)\n{',
           '    kirby_private(&kirby, address, byte);')
    insert(work / 'ppu.cpp', 'void S9xSetPPU (uint8 Byte, uint16 Address)\n{',
           '    if (Address == 0x2100) kirby_display(&kirby, Byte, Registers.PBPC, CPU.V_Counter, CPU.Cycles);')
    for write, calls in [('*(SetAddress + (Address & 0xffff)) = Byte;', [('Address', 'Byte')]),
                         ('WRITE_WORD(SetAddress + (Address & 0xffff), Word);',
                          [('Address', 'Word & 255'), ('Address + 1', 'Word >> 8')])]:
        insert(work / 'getset.h', write, '\n'.join(
            f'        kirby_host(&kirby, {a}, {v}, Memory.FillRAM + 0x3000, Registers.PBPC, CPU.V_Counter);'
            for a, v in calls))
    # Expose an extra test-only packet without changing standard memory IDs.
    insert(lib / 'libretro.cpp', 'void* retro_get_memory_data(unsigned type)\n{',
           '''    if (type == 0x534131) {
        kirby.hostPC = Registers.PBPC;
        kirby.privatePC = SA1Registers.PBPC;
        return &kirby;
    }''')
    mac = sys.platform == 'darwin'
    args = ['platform=osx', 'arch=' + ('arm64' if platform.machine() == 'arm64' else 'intel')] if mac else ['platform=unix']
    subprocess.run(['make', '-j6', *args, 'LTO='], check=True, cwd=lib)
    binary = 'snes9x_libretro.' + ('dylib' if mac else 'so')
    shutil.copyfile(lib / binary, out / binary)
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-DKIRBY', '-I', lib,
                    ROOT / 'checks/flight-reference.c', out / binary, '-o', out / 'kirby-reference'], check=True)
