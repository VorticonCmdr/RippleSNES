"""Build the standalone static site from sources. No ROM or package manager required."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / 'vendor/lakesnes'
EXPORTS = ('rom_buffer', 'rom_capacity', 'load_rom', 'is_pal', 'reset',
           'run_frame', 'framebuffer', 'audio_buffer', 'wram')


def build(site, mode1=False, events=False, lab=False):
    sdk = Path(os.environ.get('WASI_SDK_PATH', ROOT / '.tools'))
    compiler = os.environ.get('WASI_CC') or (
        shutil.which('clang-21', path=str(sdk / 'bin')) or sdk / 'bin/clang'
    )
    sdk_sysroot = sdk / 'share/wasi-sysroot'
    sysroot = os.environ.get('WASI_SYSROOT') or (
        sdk_sysroot if sdk_sysroot.exists() else sdk / 'sysroot'
    )
    if not Path(compiler).is_file() or not Path(sysroot).is_dir():
        raise SystemExit('Set WASI_SDK_PATH or both WASI_CC and WASI_SYSROOT as described in README.md')
    patches = ['0001-loader']
    if mode1:
        patches.append('0008-mode1')
    if events:
        patches.append('0009-event-clock')
    with TemporaryDirectory() as tmp:
        core = Path(tmp) / 'snes'
        shutil.copytree(VENDOR / 'snes', core)
        for name in patches:
            subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{name}.patch'],
                           cwd=tmp, check=True)
        site.mkdir(parents=True, exist_ok=True)
        sources = ['-I', ROOT / 'core', '-I', core, *sorted(core.glob('*.c'))]
        target = [compiler, '--target=wasm32-wasi', f'--sysroot={sysroot}', '-O3',
                  '-nostdlib', '-fno-builtin-printf', '-Wl,--no-entry,--strip-all',
                  *(f'-Wl,--export={name}' for name in EXPORTS)]
        player = ROOT / 'core/player.c'
        wasm = Path(tmp) / 'player.wasm'
        subprocess.run([*target, player, *sources, '-lc', '-o', wasm], check=True)
        if lab:
            probe = ROOT / 'lab/probe.c'
            subprocess.run([*target, '-Wl,--export=snapshot,--export=snapshot_data',
                            '-Wl,--export=trace_data,--export=trace_frame', probe, *sources,
                            '-lc', '-o', site / 'probe.wasm'], check=True)
            if not (mode1 or events):
                subprocess.run([os.environ.get('CC', 'cc'), '-O2', probe, *sources,
                                '-o', site / 'reference'], check=True)
                subprocess.run([*target, '-Wl,--export=elapsed,--wrap=snes_runFrame',
                                '-Wl,--wrap=ppu_runLine,--wrap=apu_runCycles',
                                player, ROOT / 'lab/profile.c', *sources, '-lc',
                                '-o', site / 'profile.wasm'], check=True)
            shutil.copyfile(wasm, site / 'player.wasm')
            print(f'{site.name}: {wasm.stat().st_size:,} bytes', flush=True)
            return
        for path in (ROOT / 'web').iterdir():
            if path.suffix in {'.js', '.html', '.css', '.svg', '.woff2', '.txt'}:
                shutil.copyfile(path, site / path.name)
        shutil.copyfile(ROOT / 'LICENSE', site / 'license.txt')
        shutil.copyfile(VENDOR / 'LICENSE.txt', site / 'lakesnes.license.txt')
        shutil.copyfile(wasm, site / 'player.wasm')
        print(f'{site}  {wasm.stat().st_size:,} bytes  {", ".join(patches)}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode1', action='store_true', help='enable guarded Mode 1 rendering')
    parser.add_argument('--events', action='store_true', help='enable event-driven clock')
    parser.add_argument('--lab', action='store_true', help='build the separate G1 matrix')
    args = parser.parse_args()
    if args.lab:
        if args.mode1 or args.events:
            parser.error('--lab builds all combinations')
        for name in ('stock', 'mode1', 'events', 'both'):
            build(ROOT / 'build/lab' / name, name in ('mode1', 'both'),
                  name in ('events', 'both'), lab=True)
    else:
        build(ROOT / 'build/site', args.mode1, args.events)
