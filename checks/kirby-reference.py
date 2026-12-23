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
x2 = '--x2' in sys.argv
alpha = '--alpha' in sys.argv
name = 'alpha' if alpha else 'x2' if x2 else 'kirby'
out = ROOT / ('build/g65' if alpha else 'build/g58' if x2 else 'build/g50')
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
    header = name + '-trace.h'
    shutil.copyfile(ROOT / 'checks' / header, work / header)
    lib = work / 'libretro'
    sources = ['dma.cpp'] if alpha else ['c4emu.cpp'] if x2 else ['sa1.cpp', 'getset.h']
    for file in [*sources, 'ppu.cpp', 'libretro/libretro.cpp']:
        path = work / file
        include = '../' + header if file.startswith('libretro') else header
        path.write_bytes(f'#include "{include}"\nextern {name.title()}Trace {name};\n'.encode() + path.read_bytes())
    if alpha:
        with (work / 'dma.cpp').open('a') as f:
            f.write('\nAlphaTrace alpha;\n')
        insert(work / 'dma.cpp', 'SDD1_decompress(sdd1_decode_buffer, in_ptr, d->TransferBytes);',
               '''                alpha_start(&alpha, Channel, (d->ABank << 16) | d->AAddress,
                            d->TransferBytes, d->BAddress, d->TransferMode);
                for (int k=0; k<(d->TransferBytes ? d->TransferBytes : 65536); ++k)
                    alpha_byte(&alpha, sdd1_decode_buffer[k]);''')
        insert(work / 'ppu.cpp', 'void S9xSetPPU (uint8 Byte, uint16 Address)\n{',
               '    if (Address == 0x2100) alpha_display(&alpha, Byte, Registers.PBPC, CPU.V_Counter, CPU.Cycles);')
        insert(lib / 'libretro.cpp', 'void* retro_get_memory_data(unsigned type)\n{',
               '    if (type == 0x534444) return &alpha;')
    elif x2:
        with (work / 'c4emu.cpp').open('a') as f:
            f.write('\nX2Trace x2;\n')
        insert(work / 'c4emu.cpp', 'void S9xSetC4 (uint8 byte, uint16 Address)\n{',
               '    x2_write(&x2, Address, byte, READ_WORD(Memory.C4RAM + 0x1f4d), Registers.PBPC);')
        insert(work / 'c4emu.cpp', 'uint8 S9xGetC4 (uint16 Address)\n{',
               '    if (Address == 0x7f5e) ++x2.polls;')
        insert(work / 'ppu.cpp', 'void S9xSetPPU (uint8 Byte, uint16 Address)\n{',
               '    if (Address == 0x2100) x2_display(&x2, Byte, Registers.PBPC, CPU.V_Counter, CPU.Cycles);')
        insert(lib / 'libretro.cpp', 'void* retro_get_memory_data(unsigned type)\n{',
               '    if (type == 0x435834) { x2_finish(&x2, Registers.PBPC, Memory.C4RAM); return &x2; }')
    else:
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
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-D' + name.upper(), '-I', lib,
                    ROOT / 'checks/flight-reference.c', out / binary, '-o', out / (name + '-reference')], check=True)
