"""Compile the pinned controller outside the emulator. No ROM files."""
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from gsu_native import ROOT, REV

src=ROOT/'build/g28/ares'
if subprocess.check_output(['git','rev-parse','HEAD'],cwd=src,text=True).strip()!=REV:
    raise SystemExit('Use the pinned G28 reference checkout')
sfc=src/'ares/sfc'
with TemporaryDirectory() as temp:
    target=Path(temp)/'reference-test'
    flags=['-O1','-fsanitize=address,undefined','-fno-sanitize-recover=all']
    subprocess.run([os.environ.get('CXX','c++'),'-std=c++20',*flags,'-I',ROOT/'core',
                    '-isystem',src/'nall','-isystem',sfc/'coprocessor/mcc',
                    ROOT/'checks/bsx-ares.cpp','-o',target],check=True)
    subprocess.run([target],check=True)

    flash=sfc/'slot/bsmemory'
    header=(flash/'bsmemory.hpp').read_text().split('#include "slot.hpp"')[0]
    source=(flash/'bsmemory.cpp').read_text()
    ctor=source[source.index('BSMemoryCartridge::BSMemoryCartridge()'):source.index('auto BSMemoryCartridge::main()')]
    logic=source[source.index('auto BSMemoryCartridge::read('):]
    (Path(temp)/'flash.inc').write_text(header.replace('private:', 'public:')+ctor+logic)
    subprocess.run([os.environ.get('CXX','c++'),'-std=c++20',*flags,'-I',ROOT/'core',
                    '-isystem',src/'nall','-isystem',temp,
                    ROOT/'checks/bsx-pack.cpp','-o',target],check=True)
    subprocess.run([target],check=True)

    snes=ROOT/'build/g31/snes9x'
    rev='e466fef5b122825090097eb78370638d554fd492'
    source=subprocess.check_output(['git','show',rev+':bsx.cpp'],cwd=snes,text=True)
    (Path(temp)/'stream.inc').write_text(source[source.index('uint8 S9xGetBSXPPU (uint16 address)'):source.index('uint8 * S9xGetBasePointerBSX (uint32 address)')])
    subprocess.run([os.environ.get('CXX','c++'),'-std=c++20',*flags,'-I',ROOT/'core',
                    '-isystem',temp,ROOT/'checks/bsx-stream.cpp','-o',target],check=True)
    subprocess.run([target],check=True)
