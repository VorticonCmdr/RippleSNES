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


def build(site, mode1=False, events=False):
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
        wasm = Path(tmp) / 'player.wasm'
        subprocess.run([compiler, '--target=wasm32-wasi', f'--sysroot={sysroot}', '-O3',
                        '-nostdlib', '-fno-builtin-printf', '-Wl,--no-entry,--strip-all',
                        *(f'-Wl,--export={name}' for name in EXPORTS),
                        '-I', ROOT / 'core', '-I', core, ROOT / 'core/player.c',
                        *sorted(core.glob('*.c')), '-lc', '-o', wasm], check=True)
        site.mkdir(parents=True, exist_ok=True)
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
    args = parser.parse_args()
    build(ROOT / 'build/site', args.mode1, args.events)
