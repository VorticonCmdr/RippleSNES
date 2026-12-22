"""Differential PPU scanlines against unpatched LakeSnes."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
FLAGS = ['-DBRIGHTNESS_TABLE', '-DWINDOW_SPANS', '-DACTIVE_LAYERS', '-DSPRITE_LISTS']


def capture(folder, name, patches, flags, wasm=False, simd=False):
    work = folder / name
    core = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', core)
    for patch in patches:
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{patch}.patch'],
                       cwd=work, check=True)
    if any(flag.startswith('-DSCAN_MODES=') for flag in flags):
        # Observe the actual row handed to the compositor in this test only.
        path = core / 'ppu.c'
        src = path.read_text()
        call = 'scan_render(ppu, line, &colors);'
        assert src.count(call) == 1
        hook = 'capture_row(colors.main, ppu->cache.needSub ? colors.sub : NULL);'
        path.write_text(src.replace(call, call + '\n    ' + hook))
    sources = [p for p in sorted(core.glob('*.c')) if p.name != 'ppu.c']
    if wasm:
        from build import wasi_tools
        clang, sysroot = wasi_tools()
        compiler = [clang, '--target=wasm32-wasi', f'--sysroot={sysroot}',
                    '-O3', '-nostdlib', sysroot / 'lib/wasm32-wasi/crt1-command.o']
        if simd:
            compiler.append('-msimd128')
    else:
        compiler = [os.environ.get('CC', 'cc'), '-O2']
    libraries = ['-lc'] if wasm else []
    subprocess.run([*compiler, *flags, '-I', core, '-I', ROOT / 'core',
                    ROOT / 'checks/ppu.c', *sources, *libraries, '-o', work / 'test'], check=True)
    trace = work / 'trace'
    with trace.open('wb') as f:
        runner = ['node', '--no-warnings', ROOT / 'checks/wasi.js'] if wasm else []
        subprocess.run([*runner, work / 'test'], stdout=f, check=True)
    return trace


parser = argparse.ArgumentParser(description=__doc__)
stage = parser.add_mutually_exclusive_group()
stage.add_argument('--g6', action='store_true')
stage.add_argument('--g7', action='store_true')
for release in (16, 17, 18):
    stage.add_argument(f'--g{release}', dest='version', action='store_const', const=release, default=0)
args = parser.parse_args()
version = args.version
wasm = args.g7 or version > 0
with TemporaryDirectory() as tmp:
    folder = Path(tmp)
    trace_flags = ['-DCHECK_SCREENS'] if args.g6 or wasm else []
    if version >= 17:
        trace_flags.append('-DTEST_PALETTE')
    if version >= 18:
        trace_flags.append('-DTEST_PRIORITIES')
    stock = capture(folder, 'stock', [], trace_flags)
    patches = ['rgba', 'composition']
    configs = [
        ('tiles', [], ['-DTILE_ROWS']),
        ('compose', [], FLAGS),
        ('cached', [], FLAGS + ['-DTILE_ROWS']),
        ('mode1-cached', ['0008-mode1'], FLAGS + ['-DTILE_ROWS']),
    ]
    if args.g6:
        configs = [
            (name, ['0008-mode1'], [*FLAGS, f'-DSCAN_MODES={mask}', *extra])
            for name, mask, extra in [
                ('basic', 3, []), ('offset', 31, []), ('hires', 127, []),
                ('all', 255, []), ('row-cache', 255, ['-DTILE_ROWS']),
                ('hybrid', 255, ['-DSCAN_HYBRID']),
            ]
        ]
    if args.g7:
        from lab.bus import SIMD
        configs = [
            (name, ['0008-mode1'] + (['simd-echo'] if 'ECHO' in parts else []),
             [*FLAGS, '-DSCAN_MODES=255', '-DSCAN_HYBRID', *('-DSIMD_' + k for k in parts)])
            for name, parts in SIMD.items()
        ]
    if version:
        from lab.bus import SIMD
        patches.append('forced-blank')
        base = [*FLAGS, '-DSCAN_HYBRID', '-DSPRITE_GROUPS']
        prefix = f'g{version}'
        if version >= 17:
            patches.append('g17-palette')
            base.append('-DDECODED_PALETTE')
        if version >= 18:
            base.append('-DREUSE_PRIORITIES')
        full = [*base, '-DSCAN_MODES=255']
        configs = [
            (prefix + '-scalar', ['0008-mode1'], full),
            (prefix + '-simd', ['0008-mode1', 'simd-echo'], [*full, *('-DSIMD_' + k for k in SIMD['full'])]),
        ]
        if version >= 18:
            # Exercise the pixel fallback for modes 1 and 7, including
            # their alternate priority orders, between scanline modes.
            mixed = [*base, '-DSCAN_MODES=0x7d']
            configs.append((prefix + '-mixed', ['0008-mode1'], mixed))
    for name, extra, flags in configs:
        trace = capture(folder, name, extra + patches, ['-DVIDEO_RGBA', *trace_flags, *flags],
                        wasm=wasm, simd=args.g7 or name.endswith('-simd'))
        subprocess.run(['cmp', stock, trace], check=True)
        print(f'PASS {name} matched {trace.stat().st_size:,} bytes', flush=True)
