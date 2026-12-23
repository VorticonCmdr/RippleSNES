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
name = 'spc'
out = ROOT / 'build/g74'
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
    # Keep both the generated and local retail paths in this private adapter.
    lib = work / 'libretro'
    shutil.copyfile(ROOT / 'checks/league-trace.h', work / 'league-trace.h')
    for file in ('spc7110.cpp', 'srtc.cpp', 'dma.cpp', 'libretro/libretro.cpp'):
        path = work / file
        header = '../league-trace.h' if file.startswith('libretro') else 'league-trace.h'
        path.write_bytes(f'#include "{header}"\n'.encode() + path.read_bytes())
    with (work / 'spc7110.cpp').open('a') as f:
        f.write('\nLeagueTrace league;\n')
    insert(work / 'spc7110.cpp', 'void S9xSetSPC7110 (uint8 byte, uint16 address)\n{',
           '    if (address>0x4800 && address<=0x480b) league_sample(address&15,byte);')
    dma = work / 'dma.cpp'
    dma.write_bytes(dma.read_bytes().replace(b'= s7emu.decomp.read();', b'= league_sample(0,s7emu.decomp.read());'))
    rtc = work / 'spc7110emu.cpp'
    text = rtc.read_text()
    assert text.count('time(0)') == 1
    text = text.replace('return decomp.read();','return league_sample(0,decomp.read());')
    rtc.write_text('extern unsigned ripple_frame;\n'+text.replace('time(0)', '(100+(ripple_frame ? (ripple_frame-1)*1000/60099 : 0))'))
    # Sharp clock tests use a fixed epoch and the previous NTSC frame boundary.
    sharp = work / 'srtcemu.cpp'
    text = sharp.read_text()
    assert text.count('time(0)') == 1
    sharp.write_text('extern unsigned ripple_frame;\n'+text.replace('time(0)', '(ripple_frame ? (ripple_frame-1)*1000/60099 : 0)'))
    sharp = work / 'srtc.cpp'
    text = sharp.read_text()
    assert text.count('srtcemu.mmio_read(address)') == text.count('srtcemu.mmio_write(address, data)') == 1
    sharp.write_text(text.replace('srtcemu.mmio_read(address)', 'league_sample(0,srtcemu.mmio_read(address))')
                    .replace('srtcemu.mmio_write(address, data)', 'srtcemu.mmio_write(address, league_sample(1,data))'))
    frontend = lib / 'libretro.cpp'
    frontend.write_bytes(b'unsigned ripple_frame = 0;\n'+frontend.read_bytes())
    insert(frontend, 'void retro_run()\n{', '    ++ripple_frame;')
    insert(frontend, 'void* retro_get_memory_data(unsigned type)\n{',
           '    if (type == 0x7110) return &league;')
    mac = sys.platform == 'darwin'
    args = ['platform=osx', 'arch=' + ('arm64' if platform.machine() == 'arm64' else 'intel')] if mac else ['platform=unix']
    subprocess.run(['make', '-j6', *args, 'LTO='], check=True, cwd=lib)
    binary = 'snes9x_libretro.' + ('dylib' if mac else 'so')
    shutil.copyfile(lib / binary, out / binary)
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-D' + name.upper(), '-I', lib,
                    ROOT / 'checks/flight-reference.c', out / binary, '-o', out / (name + '-reference')], check=True)
