"""Build the standalone static site from sources. No ROM or package manager required."""

import argparse
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
from time import perf_counter
from tempfile import TemporaryDirectory

from lab import bus, dispatch, compiler as experiments

ROOT = Path(__file__).resolve().parent
VENDOR = ROOT / 'vendor/lakesnes'
EXPORTS = ('rom_buffer', 'rom_capacity', 'load_rom', 'is_pal', 'reset',
           'run_frame', 'framebuffer', 'audio_buffer', 'wram')


def wasi_tools():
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
    return compiler, Path(sysroot)


def build(site, mode1=False, events=False, lab=False, *, variant='stock', matrix=False, options=(),
          video='stock', ppu=(), scanlines=None, simd=None, timing=(),
          interpreter=None, costs=None, tools=False, compat=False, shortcuts=False, bulk=False,
          blank=False, sprite_groups=False, palette=False, reuse_priorities=False, mapped_reads=False,
          pointing=False, mouse=False, devices=False, test_device=False, gsu=False, gsu_cpu=False,
          gsu_timing=False, gsu_pixels=False, variants=False, gsu_batch=False, region_guard=False,
          dsp1=False, dsp1_protocol=False, dsp1_math=False, dsp1_transforms=False, dsp1_projection=False,
          dsp1_sync_row=False, dsp1_trace=False, dsp1_rom_pages=False, sa1=False, sa1_cpu=False, sa1_step=False,
          sa1_timing=False, sa1_irq=False, sa1_math=False, sa1_dma=False, sa1_chars=False,
          sa1_trace=False, sa1_player=False, sa1_fast=False, cx4=False, cx4_cpu=False, cx4_step=False,
          cx4_cache=False, cx4_timing=False, cx4_dma=False, cx4_trace=False, cx4_player=False, cx4_fast=False, sdd1=0, sdd1_trace=False, league_trace=False, spc7110=0, spc_trial=None, srtc=0, dsp2=0, obc1=0, st010=0, dsp4=0, dsp3=0, st011=0, st018=0, st018_trace=False, bsx=0,
          line_probe=None, symbols=None, trials=(), prepare_sources=None):
    events = events or 'events' in timing
    compiler, sysroot = wasi_tools()
    config = experiments.MATRIX[variant]
    patches = ['0001-loader']
    if simd and 'ECHO' in bus.INTRINSICS[simd]:
        patches.append('simd-echo')
    if mode1 or scanlines:
        patches.append('0008-mode1')
    if events:
        patches.append('0009-event-clock')
    patches.extend(config.patches)
    if options:
        patches.append('bus-dma')
    if video != 'stock':
        patches.append('rgba')
    if any(key != 'brightness' for key in ppu):
        patches.append('composition')
    patches.extend(k for k in timing if k != 'events')
    if compat:
        patches.extend(('g12-cpu', 'g12-ports', 'g12-boards'))
    if shortcuts:
        if not (compat and events and 'bus' in options) or trials:
            raise ValueError('CPU access shortcuts require the G12 event clock and bus map')
        patches.append('g13-access')
    if mapped_reads:
        if not shortcuts or not {'guard', 'masks'}.issubset(options):
            raise ValueError('Mapped CPU reads require G13 shortcuts and the DMA guard and masks')
        patches.append('g19-mapped-read')
    if pointing:
        if not mapped_reads or interpreter != 'batch' or not tools:
            raise ValueError('Direct pointing requires the G19 player')
        patches.append('g20-pointing')
    if mouse:
        if not pointing:
            raise ValueError('Mouse support requires the G20 player')
        patches.append('g22-mouse')
    if bulk:
        if not (shortcuts and tools):
            raise ValueError('Bulk snapshots require the G13 player')
        patches.append('g14-snapshots')
    if blank:
        if video != 'compact' or not scanlines:
            raise ValueError('Forced blank requires the compact scanline renderer')
        patches.append('forced-blank')
    if palette:
        patches.append('g17-palette')
    if variants and not (gsu_pixels and region_guard):
        raise ValueError('GSU variants require pixel operations and region checks')
    if gsu_pixels and not gsu_timing:
        raise ValueError('GSU pixels require timed execution')
    if gsu_timing and not gsu_cpu:
        raise ValueError('GSU timing requires the interpreter')
    if gsu_cpu and not gsu:
        raise ValueError('GSU interpreter requires the MARIO board')
    if gsu and (not devices or test_device):
        raise ValueError('The Super FX development board needs a separate device build')
    if dsp1_trace and not dsp1_sync_row:
        raise ValueError('DSP-1 system trace requires the integration probe')
    if dsp1_sync_row and not dsp1_projection:
        raise ValueError('DSP-1 raster synchronization requires projection')
    if dsp1_projection and not dsp1_transforms:
        raise ValueError('DSP-1 projection requires the transform probe')
    if dsp1_transforms and not dsp1_math:
        raise ValueError('DSP-1 transforms require fixed-point arithmetic')
    if dsp1_math and not dsp1_protocol:
        raise ValueError('DSP-1 arithmetic requires the timed protocol')
    if dsp1_protocol and not dsp1:
        raise ValueError('The command protocol needs a DSP-1 board')
    if dsp1 and (not devices or test_device):
        raise ValueError('The DSP-1 probe needs a separate device build')
    if sa1_cpu:
        if not sa1 or not devices or 'direct-cpu' not in patches:
            raise ValueError('The SA-1 CPU requires the SA-1 board and direct CPU path')
        patches.append('g44-cpu')
    if test_device and not devices:
        raise ValueError('The test device requires cartridge support')
    if devices:
        if not mouse:
            raise ValueError('Cartridge devices require the G22 base player')
        patches.append('g26-devices')
    if gsu:
        patches.append('g27-board')
        if gsu_batch:
            patches.append('g34-wait')
        if region_guard:
            patches.append('g32-region')
    if sa1_timing:
        if not sa1_cpu or not gsu_batch or sa1_step:
            raise ValueError('SA-1 timing requires the CPU and shared device clock')
        patches.append('g45-bus')
    if sa1_irq:
        if not sa1_timing:
            raise ValueError('SA-1 interrupts require the shared clock')
        patches.append('g46-vectors')
    if sa1_chars:
        if not sa1_dma:
            raise ValueError('Character conversion requires SA-1 DMA')
        patches.append('g49-characters')
    if (sa1_fast or sa1_player or sa1_trace) and not sa1_chars:
        raise ValueError('The SA-1 player and system probes require both conversion engines')
    if sa1_dma and not sa1_math:
        raise ValueError('SA-1 DMA requires the G47 peripheral configuration')
    if sa1_math and not sa1_irq:
        raise ValueError('SA-1 arithmetic requires the peripheral scheduler')
    if sdd1:
        patches.append('g61-header')
    if sdd1 >= 63:
        patches.append('g63-sdd1-dma')
    if sdd1 >= 66:
        patches.append('g66-state-words')
    if obc1 >= 93:
        patches.append('g93-scope')
    if obc1 >= 94:
        patches.append('g94-scope')
    if obc1 >= 97:
        patches.append('g97-scope')
    if bsx:
        patches.append('g150-receiver')
    if set(trials) - {'blank'}:
        patches.append('profile-trials')
    if 'blank' in trials:
        patches.append('profile-blank')
    with TemporaryDirectory() as tmp:
        core = Path(tmp) / 'snes'
        shutil.copytree(VENDOR / 'snes', core)
        for name in patches:
            subprocess.run(['patch', '-s', '-p1', '-i', ROOT / f'patches/{name}.patch'],
                           cwd=tmp, check=True)
        if prepare_sources:
            prepare_sources(core)
        if interpreter:
            started = perf_counter()
            dispatch.apply(core, interpreter)
            if costs is not None:
                costs['generateMs'] = round((perf_counter() - started) * 1000, 3)
        site.mkdir(parents=True, exist_ok=True)
        defines = ['-D' + bus.FLAGS[k] for k in options]
        defines.extend('-DTRIAL_' + name.upper() for name in trials if name != 'blank')
        defines.extend('-D' + bus.PPU_FLAGS[k] for k in ppu)
        if scanlines:
            defines.append(f'-DSCAN_MODES={bus.SCANS[scanlines]}')
        if palette:
            defines.append('-DDECODED_PALETTE')
        if reuse_priorities:
            defines.append('-DREUSE_PRIORITIES')
        if sprite_groups:
            defines.append('-DSPRITE_GROUPS')
        if scanlines == 'hybrid':
            defines.append('-DSCAN_HYBRID')
        if simd:
            defines.append('-msimd128')
            defines.extend('-DSIMD_' + feature for feature in bus.INTRINSICS[simd])
        exports = EXPORTS
        if mouse:
            defines.append('-DSNES_MOUSE')
            exports += ('mouse_ports', 'connect_mice', 'valid_state_size')
        if pointing:
            defines.append('-DDIRECT_POINTING')
            exports += ('run_point_frame',)
        if compat:
            defines.append('-DG12_COMPAT')
            exports += ('cartridge_board',)
        if bulk:
            defines.append('-DBULK_SNAPSHOTS')
        if tools:
            defines.append('-DPLAYER_TOOLS')
            exports += ('battery_size', 'battery_buffer', 'state_size', 'save_state',
                        'load_state', 'ahead_frame', 'power_on')
        if video != 'stock':
            defines.append('-DVIDEO_RGBA')
        if video == 'compact':
            defines.append('-DVIDEO_COMPACT')
            exports += ('frame_width', 'frame_height')
        sources = [*defines, '-I', ROOT / 'core', '-I', core, *sorted(core.glob('*.c'))]
        if devices:
            sources.extend(['-DCART_DEVICES', ROOT / 'core/expansion.c'])
        if gsu:
            sources.extend(['-DGSU_BOARD', ROOT / 'core/gsu.c'])
        if gsu_cpu:
            sources.extend(['-DGSU_CPU', ROOT / 'core/gsu_cpu.c'])
        if gsu_timing:
            sources.extend(['-DGSU_TIMING', ROOT / 'core/gsu_timing.c'])
        if gsu_batch:
            sources.append('-DGSU_BATCH')
        if variants:
            sources.append('-DGSU_VARIANTS')
            exports += ('cartridge_model',)
        if gsu_pixels:
            sources.extend(['-DGSU_PIXELS', ROOT / 'core/gsu_pixels.c'])
        if dsp1:
            sources.extend(['-DDSP1_BOARD', ROOT / 'core/dsp1.c'])
        if dsp1_protocol:
            sources.extend(['-DDSP1_PROTOCOL', ROOT / 'core/dsp1_protocol.c'])
        if dsp1_math:
            from lab import dsp1_tables
            dsp1_tables.generate(core)
            sources.extend(['-DDSP1_MATH', ROOT / 'core/dsp1_math.c'])
        if dsp1_transforms:
            sources.extend(['-DDSP1_TRANSFORMS', ROOT / 'core/dsp1_transform.c'])
        if dsp1_projection:
            sources.extend(['-DDSP1_PROJECTION', ROOT / 'core/dsp1_projection.c'])
        if dsp1_rom_pages:
            sources.extend(['-DDSP1_ROM_PAGES', '-DGSU_DIRECT_SYNC'])
        if dsp1_sync_row:
            sources.append('-DDSP1_SYNC_ROW')
        if bsx:
            sources.extend([f'-DBSX_STAGE={bsx}', ROOT / 'core/bsx.c'])
            exports += ('load_bsx', 'bsx_flash', 'bsx_info')
        if st018:
            sources.extend([f'-DST018_STAGE={st018}', ROOT / 'core/st018.c'])
            if st018 == 135:
                exports += ('st018_first',)
            else:
                sources.append(ROOT / 'core/st018_bus.c')
                exports += ('load_st018',)
                if st018 >= 140:
                    sources.append(ROOT / 'core/arm6.c')
                if st018 == 141 or st018_trace:
                    sources.append('-DST018_TRACE')
                    exports += ('st018_trace',)
        if st011:
            sources.extend([f'-DST011_STAGE={st011}', ROOT / 'core/st011.c'])
            if st011 == 125:
                exports += ('st011_trace',)
            else:
                sources.append(ROOT / 'core/upd96050.c')
                exports += ('load_st011',)
                if st011 == 131:
                    exports += ('st011_trace',)
        if dsp3:
            sources.extend([f'-DDSP3_STAGE={dsp3}', ROOT / 'core/dsp3.c'])
            if dsp3 in (115, 122):
                exports += ('dsp3_trace',)
        if dsp4:
            sources.extend([f'-DDSP4_STAGE={dsp4}', ROOT / 'core/dsp4.c'])
            if dsp4 in (106, 112):
                exports += ('dsp4_trace',)
        if st010 >= 101:
            from lab import st010_tables
            st010_tables.generate(core)
        if st010:
            sources.extend([f'-DST010={st010}', ROOT / 'core/st010.c'])
            if st010 in (99, 103):
                exports += ('st010_trace',)
        if obc1 >= 95:
            exports += ('scope_supported',)
        if obc1:
            sources.extend([f'-DOBC1={obc1}', ROOT / 'core/obc1.c'])
        if dsp2:
            sources.extend([f'-DDSP2={dsp2}', ROOT / 'core/dsp2.c'])
            if dsp2 in (83, 87):
                exports += ('dungeon_trace',)
        if srtc:
            sources.extend([f'-DSRTC={srtc}', ROOT / 'core/srtc.c'])
        if srtc >= 81:
            exports += ('rtc_size',)
        if srtc == 80:
            exports += ('sharp_trace',)
        if spc7110:
            sources.extend([f'-DSPC7110={spc7110}', ROOT / 'core/spc7110.c'])
        if league_trace:
            sources.extend([ROOT / 'checks/league-trace.c',
                            '-Wl,--wrap=spc_dcu_read,--wrap=spc_dcu_write'])
            exports += ('league_trace',)
        if spc_trial:
            sources.append('-DSPC_PACKED_COLORS')
            if spc_trial == 'colors':
                sources.append('-DSPC_SLOW_ROM')
        if spc7110 >= 69:
            sources.append(ROOT / 'core/spc7110_data.c')
        if spc7110 >= 70:
            sources.append(ROOT / 'core/spc7110_math.c')
        if spc7110 >= 71:
            sources.append(ROOT / 'core/spc7110_decode.c')
        if spc7110 >= 72:
            sources.append(ROOT / 'core/spc7110_dcu.c')
        if spc7110 >= 73:
            sources.append(ROOT / 'core/spc7110_rtc.c')
            exports += ('rtc_buffer', 'rtc_load')
        if sdd1:
            sources.extend(['-DSDD1_BOARD', ROOT / 'core/sdd1.c'])
        if sdd1 >= 62:
            sources.append(ROOT / 'core/sdd1_decode.c')
        if sdd1 >= 63:
            sources.extend(['-DSDD1_DMA', ROOT / 'core/sdd1_dma.c'])
        if sdd1 >= 64:
            sources.append('-DSDD1_STREAM')
        if sdd1 in (63, 64):
            sources.extend(['-DSDD1_MONITOR', ROOT / 'checks/sdd1-monitor.c'])
            exports += ('sdd1_trace',)
        if sdd1 >= 67:
            sources.append('-DSDD1_PAGES')
        if sdd1 >= 66:
            sources.extend(['-DSDD1_PLAYER', ROOT / 'core/sdd1_state.c'])
        if sdd1 == 65 or sdd1_trace:
            sources.extend([ROOT / 'checks/alpha-trace.c',
                            '-Wl,--wrap=ppu_write,--wrap=snes_runFrame,--wrap=sdd1_dma_read'])
            exports += ('alpha_trace', 'alpha_full_brightness')
        if spc7110 >= 75:
            sources.append(ROOT / 'core/spc7110_state.c')
        if spc7110 == 71:
            sources.append(ROOT / 'checks/spc7110-decode.c')
            exports += ('spc_start', 'spc_pull')
        if sdd1 == 62:
            sources.append(ROOT / 'checks/sdd1-decode.c')
            exports += ('sdd1_start', 'sdd1_pull')
        if sdd1 == 61:
            sources.extend([ROOT / 'checks/sdd1-first.c', '-Wl,--wrap=dma_startDma'])
            exports += ('sdd1_first',)
        if cx4:
            sources.extend(['-DCX4_BOARD', ROOT / 'core/cx4.c'])
        if cx4_cpu:
            sources.extend(['-DCX4_CPU', ROOT / 'core/cx4_cpu.c'])
        if cx4_cache:
            from lab import cx4_table
            cx4_table.generate(core)
            sources.extend(['-DCX4_CACHE', ROOT / 'core/cx4_cache.c'])
        if cx4_step:
            sources.append('-DCX4_STEP_PROBE')
            exports += ('step_cx4',)
        if cx4_timing:
            sources.extend(['-DCX4_TIMING', ROOT / 'core/cx4_timing.c'])
        if cx4_dma:
            sources.extend(['-DCX4_DMA', ROOT / 'core/cx4_dma.c'])
        if cx4_fast:
            sources.append('-DCX4_FAST')
        if cx4_player:
            sources.extend(['-DCX4_PLAYER', ROOT / 'core/cx4_state.c'])
        if cx4_trace:
            sources.extend(['-DCX4_TRACE', ROOT / 'checks/x2-trace.c',
                            '-Wl,--wrap=ppu_write,--wrap=snes_runFrame'])
            exports += ('x2_trace', 'x2_full_brightness')
        if sa1:
            sources.extend(['-DSA1_BOARD', ROOT / 'core/sa1.c'])
        if sa1_cpu:
            sources.extend(['-DSA1_CPU', ROOT / 'core/sa1_cpu.c'])
        if sa1_timing:
            sources.extend(['-DSA1_TIMING', ROOT / 'core/sa1_timing.c'])
        if sa1_irq:
            sources.extend(['-DSA1_IRQ', ROOT / 'core/sa1_irq.c'])
        if sa1_math:
            sources.extend(['-DSA1_MATH', ROOT / 'core/sa1_math.c'])
        if sa1_dma:
            sources.extend(['-DSA1_DMA', ROOT / 'core/sa1_dma.c'])
        if sa1_chars:
            sources.extend(['-DSA1_CHARS', ROOT / 'core/sa1_chars.c'])
        if sa1_fast:
            sources.append('-DSA1_FAST_BUS')
        if sa1_player:
            sources.extend(['-DSA1_PLAYER', ROOT / 'core/sa1_state.c'])
        if sa1_trace:
            sources.extend(['-DSA1_BUS_TRACE', ROOT / 'checks/kirby-trace.c',
                            '-Wl,--wrap=ppu_write,--wrap=snes_runFrame'])
            exports += ('kirby_trace', 'kirby_full_brightness')
        if sa1_step:
            sources.append('-DSA1_STEP_PROBE')
            exports += ('step_sa1',)
        if dsp1_trace:
            sources.extend([ROOT / 'checks/kart-trace.c',
                            '-Wl,--wrap=dsp1_transfer,--wrap=dsp1_status,--wrap=cart_schedule'])
            exports += ('dsp1_trace', 'dsp1_immediate')
        if test_device:
            sources.extend(['-DTEST_DEVICE', ROOT / 'checks/device.c'])
        flags, training = experiments.flags(config, Path(tmp), compiler, sources)
        target = [compiler, '--target=wasm32-wasi', f'--sysroot={sysroot}', *flags,
                  '-nostdlib', '-fno-builtin-printf', '-Wl,--no-entry,--strip-all',
                  *(f'-Wl,--export={name}' for name in exports)]
        player = ROOT / 'core/player.c'
        wasm = Path(tmp) / 'player.wasm'
        started = perf_counter()
        subprocess.run([*target, player, *sources, '-lc', '-o', wasm], check=True)
        if line_probe:
            subprocess.run([*target, '-Wl,--wrap=ppu_runLine,--export=blank_rows',
                            player, ROOT / 'lab/blank.c', *sources, '-lc', '-o', line_probe],
                           check=True)
        if symbols:
            named = [flag if flag != '-Wl,--no-entry,--strip-all' else
                     '-Wl,--no-entry,--strip-debug' for flag in target]
            subprocess.run([*named, player, *sources, '-lc', '-o', symbols], check=True)
            if not symbols.read_bytes().startswith(wasm.read_bytes()):
                raise RuntimeError('Profile module differs from release before custom sections')
        if costs is not None:
            costs['compileLinkMs'] = round((perf_counter() - started) * 1000, 3)
        if config.optimize:
            experiments.postprocess(wasm)
        if lab:
            probe = ROOT / 'lab/probe.c'
            counters = ['-DTILE_STATS', '-Wl,--export=tile_stats'] if 'tiles' in ppu else []
            subprocess.run([*target, *counters, '-Wl,--export=snapshot,--export=snapshot_data',
                            '-Wl,--export=trace_data,--export=trace_frame', probe, *sources,
                            '-lc', '-o', site / 'probe.wasm'], check=True)
            if config.optimize:
                experiments.postprocess(site / 'probe.wasm')
            if not (mode1 or scanlines or events or options or ppu) and variant == video == 'stock':
                subprocess.run([os.environ.get('CC', 'cc'), '-O2', probe, *sources,
                                '-o', site / 'reference'], check=True)
            if not (mode1 or scanlines or events or matrix):
                subprocess.run([*target, '-Wl,--export=elapsed,--wrap=snes_runFrame',
                                '-Wl,--wrap=ppu_runLine,--wrap=apu_runCycles',
                                player, ROOT / 'lab/profile.c', *sources, '-lc',
                                '-o', site / 'profile.wasm'], check=True)
            shutil.copyfile(wasm, site / 'player.wasm')
            print(f'{site.name}: {wasm.stat().st_size:,} bytes', flush=True)
            return compiler, training
        for path in (ROOT / 'web').iterdir():
            if path.name.startswith('bsx') and not bsx:
                continue
            if (path.name in ('st011.js', 'seta.js') and not st011) or (path.name == 'st018.js' and not st018):
                continue
            if path.suffix in {'.js', '.html', '.css', '.svg', '.woff2', '.txt'}:
                shutil.copyfile(path, site / path.name)
        if gsu_cpu:
            shutil.copyfile(ROOT / 'core/ares.license.txt', site / 'ares.license.txt')
        shutil.copyfile(ROOT / 'LICENSE', site / 'license.txt')
        shutil.copyfile(VENDOR / 'LICENSE.txt', site / 'lakesnes.license.txt')
        shutil.copyfile(wasm, site / 'player.wasm')
        print(f'{site}  {wasm.stat().st_size:,} bytes  {", ".join(patches + defines)}')


def simd_site(site, simd, timing=(), interpreter=None, *, version=0, profile=False,
              line_probe=None, scalar_trial=None, test_device=False, sdd1_trace=False, spc_trial=None, league_trace=False, st018_trace=False):
    config = dict(tools=version >= 11, compat=version >= 12, shortcuts=version >= 13,
                  bulk=version >= 14, blank=version >= 15, sprite_groups=version >= 16,
                  palette=version >= 17, mapped_reads=version >= 19,
                  pointing=version >= 20, mouse=version >= 22, variant='direct',
                  devices=version >= 26, test_device=test_device, gsu=version >= 27,
                  gsu_cpu=version >= 28, gsu_timing=version >= 29, gsu_pixels=version >= 30,
                  region_guard=version >= 32, variants=version >= 33, gsu_batch=version >= 34,
                  dsp1=version >= 35, dsp1_protocol=version >= 36, dsp1_math=version >= 37,
                  dsp1_transforms=version >= 38, dsp1_projection=version >= 39,
                  dsp1_sync_row=version >= 40, dsp1_trace=version == 40, dsp1_rom_pages=version >= 42,
                  sa1=version >= 43, sa1_cpu=version >= 44, sa1_step=version == 44,
                  sa1_timing=version >= 45, sa1_irq=version >= 46, sa1_math=version >= 47, sa1_dma=version >= 48,
                  sa1_chars=version >= 49, sa1_trace=version == 50, sa1_player=version >= 51,
                  sa1_fast=version >= 52, cx4=version >= 53,
                  cx4_cpu=version >= 54, cx4_step=version in (54, 55), cx4_cache=version >= 55,
                  cx4_timing=version >= 56, cx4_dma=version >= 57, cx4_trace=version == 58, cx4_player=version >= 59,
                  st018_trace=st018_trace, st018=min(version,144) if version >= 135 else 0,
                  bsx=version if version >= 145 else 0,
                  st011=min(version,134) if version >= 125 else 0,
                  dsp3=version if version >= 115 else 0,
                  dsp4=version if version >= 106 else 0,
                  st010=version if version >= 99 else 0,
                  obc1=version if version >= 90 else 0,
                  dsp2=version if version >= 83 else 0,
                  srtc=version if version >= 77 else 0,
                  spc7110=min(version,76) if version >= 68 else 0, spc_trial=spc_trial, league_trace=league_trace,
                  cx4_fast=version >= 60, sdd1=version if version >= 61 else 0, sdd1_trace=sdd1_trace,
                  options=bus.ALL, ppu=bus.COMPOSITION['compose'], video='compact',
                  scanlines='hybrid', timing=timing, interpreter=interpreter)
    with TemporaryDirectory() as tmp:
        if profile:
            site.mkdir(parents=True, exist_ok=True)
        # G18 improved SIMD. The scalar trial repeatedly lost on PAL modes
        # and dense sprites, so keep that trial outside the served site.
        build(Path(tmp), simd=simd, line_probe=line_probe, reuse_priorities=version >= 18,
              symbols=site / 'named-simd.wasm' if profile else None, **config)
        build(site, symbols=site / 'named.wasm' if profile else None, **config)
        shutil.copyfile(Path(tmp) / 'player.wasm', site / 'player-simd.wasm')
        if scalar_trial:
            build(Path(tmp), reuse_priorities=True, **config)
            shutil.copyfile(Path(tmp) / 'player.wasm', scalar_trial)
        index = site / 'index.html'
        attributes = 'data-simd data-gsu-cpu' if version >= 28 else 'data-simd'
        if version >= 32:
            attributes += ' data-mario'
        if version >= 33:
            attributes += ' data-gsu-variants'
        if version >= 41:
            attributes += ' data-dsp1'
        if version >= 51:
            attributes += ' data-sa1'
        if version >= 59:
            attributes += ' data-cx4'
        if version >= 66:
            attributes += ' data-sdd1'
        if version >= 88:
            attributes += ' data-dsp2'
        if version >= 104:
            attributes += ' data-st010'
        if version >= 113:
            attributes += ' data-dsp4'
        if version >= 123:
            attributes += ' data-dsp3'
        if version >= 81:
            attributes += ' data-srtc'
        if version >= 75:
            attributes += ' data-spc7110'
        index.write_text(index.read_text().replace('<html ', f'<html {attributes} ', 1))
    if profile and version == 12:
        # Keep all experimental players separate from the G12 control.
        for name in ('clock', 'read', 'clock-read', 'bulk', 'clock-read-bulk',
                     'blank', 'clock-read-bulk-blank'):
            build(site / name, simd=simd, trials=name.split('-'), **config)


def verified_catalog(root, filename='catalog.json'):
    # Evidence is tied to the exact reviewed record, including guards and
    # mappings. Neither the review index nor the reports ship to the browser.
    catalog = json.loads((root / 'profiles' / filename).read_text())
    reports = json.loads((root / 'profiles/verified.json').read_text())
    if (set(catalog) != {'version', 'profiles'} or catalog['version'] != 1
            or not isinstance(catalog['profiles'], list)):
        raise ValueError('Expected a version 1 pointing catalog')
    seen = set()
    for profile in catalog['profiles']:
        digest = profile.get('sha256')
        if not isinstance(digest, str) or not re.fullmatch('[a-f0-9]{64}', digest) or digest in seen:
            raise ValueError('Invalid or duplicate pointing profile digest')
        seen.add(digest)
        record = json.dumps(profile, sort_keys=True, separators=(',', ':'), allow_nan=False)
        key = hashlib.sha256(record.encode()).hexdigest()
        if key not in reports or not (root / reports[key]).is_file():
            raise ValueError(f'No verification report for profile {key}. See docs/g23.md')
    return catalog


def mouse_ports(root):
    # The player needs only the tested port. Names stay in the review files.
    ports = {}
    for entry in verified_catalog(root, 'mice.json')['profiles']:
        if (set(entry) != {'name', 'sha256', 'port'} or type(entry['port']) is not int
                or entry['port'] not in (1, 2)):
            raise ValueError('Invalid SNES mouse recommendation')
        ports[entry['sha256']] = entry['port']
    return ports


def worker_site(site, version, *, profile=False, line_probe=None, scalar_trial=None, test_device=False):
    catalog = verified_catalog(ROOT) if version >= 20 else None
    ports = mouse_ports(ROOT) if version >= 22 else None
    simd_site(site, 'full', bus.FAST, 'batch', version=version, profile=profile,
              line_probe=line_probe, scalar_trial=scalar_trial, test_device=test_device)
    index = site / 'index.html'
    html = index.read_text().replace('<html ', '<html data-worker ', 1)
    if version >= 95:
        html = html.replace('<html ', '<html data-scope ', 1)
    if version >= 21:
        html = html.replace('<html ', '<html data-gestures ', 1)
    if version >= 20:
        # Keep the flat site self-contained. No per-ROM network requests.
        data = json.dumps(catalog, separators=(',', ':'), allow_nan=False).replace('<', r'\u003c')
        html = html.replace('</head>', f'<script id="pointing" type="application/json">{data}</script>\n  </head>')
    if ports:
        data = json.dumps(ports, separators=(',', ':'))
        html = html.replace('</head>', f'<script id="mousePorts" type="application/json">{data}</script>\n  </head>')
    index.write_text(html)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    renderer = parser.add_mutually_exclusive_group()
    renderer.add_argument('--scanlines', choices=bus.SCANS,
                          help='enable cumulative mode groups or all modes with the short Mode 1 loop')
    renderer.add_argument('--mode1', action='store_true', help='enable guarded Mode 1 rendering')
    parser.add_argument('--events', action='store_true', help='enable event-driven clock')
    parser.add_argument('--lab', action='store_true', help='build the separate G1 matrix')
    parser.add_argument('--g2', action='store_true', help='build the compiler comparison matrix')
    parser.add_argument('--variant', choices=experiments.MATRIX, help='compiler variant for the site')
    parser.add_argument('--g3', action='store_true', help='build the bus and DMA matrix')
    parser.add_argument('--bus', action='store_true', help='map ROM, WRAM and SRAM pages')
    parser.add_argument('--guard', action='store_true', help='skip DMA calls when idle')
    parser.add_argument('--masks', action='store_true', help='iterate active DMA channels')
    parser.add_argument('--span', action='store_true', help='group quiet PPU transfers (requires --bus)')
    parser.add_argument('--g4', action='store_true', help='build the frame output matrix')
    parser.add_argument('--video', choices=('stock', 'rgba', 'compact'), help='frame output path')
    parser.add_argument('--g5', action='store_true', help='build the tile and composition matrix')
    parser.add_argument('--g6', action='store_true', help='build the scanline matrix')
    parser.add_argument('--g7', action='store_true', help='build the Wasm SIMD matrix')
    parser.add_argument('--simd', choices=bus.INTRINSICS, help='build a G6 hybrid site with SIMD and scalar fallback')
    parser.add_argument('--g8', action='store_true', help='build the time and audio matrix')
    parser.add_argument('--profile', action='store_true', help='build G12 with matching Wasm symbols and isolated timing trials')
    parser.add_argument('--overall-g18', action='store_true', help='build stock, G18 and matching profiling modules')
    parser.add_argument('--overall', action='store_true', help='build stock and G12 for direct comparison')
    parser.add_argument('--league', action='store_true', help='build the private SPC7110 trace probe')
    for stage in (145, 153, 154):
        parser.add_argument(f'--g{stage}', action='store_true', help='Isolated BS-X and Satellaview probe')
    parser.add_argument('--g144', action='store_true', help='ST018 ROM and polling probe')
    parser.add_argument('--g143', action='store_true', help='ST018 state and profiling probe')
    parser.add_argument('--g141', action='store_true', help='ST018 mailbox replay probe')
    parser.add_argument('--g140', action='store_true', help='clocked ST018 probe')
    parser.add_argument('--g136', action='store_true', help='ST018 firmware probe')
    parser.add_argument('--g135', action='store_true', help='ST018 board probe')
    parser.add_argument('--g134', action='store_true', help='ST011 ROM and request wait probe')
    parser.add_argument('--g133', action='store_true', help='ST011 persistence probe')
    parser.add_argument('--g131', action='store_true', help='ST011 bus replay probe')
    parser.add_argument('--g130', action='store_true', help='clocked ST011 probe')
    parser.add_argument('--g126', action='store_true', help='ST011 local firmware probe')
    parser.add_argument('--g125', action='store_true', help='isolated ST011 board')
    parser.add_argument('--g124', action='store_true', help='DSP-3 fixed ROM pages')
    parser.add_argument('--g124-pair', action='store_true', help='compare G123/G124 with G114 and G25 controls')
    parser.add_argument('--g123', action='store_true', help='DSP-3 player and persistence')
    parser.add_argument('--g122', action='store_true', help='DSP-3 system integration')
    parser.add_argument('--g121', action='store_true', help='DSP-3 hex-grid movement')
    parser.add_argument('--g120', action='store_true', help='DSP-3 decoder output and restart')
    parser.add_argument('--g119', action='store_true', help='DSP-3 decoder input and tables')
    parser.add_argument('--g118', action='store_true', help='DSP-3 bitmap conversion')
    parser.add_argument('--g117', action='store_true', help='DSP-3 coordinates and diagnostics')
    parser.add_argument('--g116', action='store_true', help='DSP-3 command protocol and timing')
    parser.add_argument('--g115', action='store_true', help='DSP-3 board detection and memory mapping')
    parser.add_argument('--g114', action='store_true', help='DSP-4 fixed ROM pages')
    parser.add_argument('--g114-pair', action='store_true', help='build G25, G105, G113 and G114 benchmarks')
    parser.add_argument('--g113', action='store_true', help='DSP-4 player and persistence')
    parser.add_argument('--g112', action='store_true', help='DSP-4 system integration')
    parser.add_argument('--g111', action='store_true', help='DSP-4 split-screen roads and lighting')
    parser.add_argument('--g110', action='store_true', help='DSP-4 polygon and sprite projection')
    parser.add_argument('--g109', action='store_true', help='DSP-4 road projection')
    parser.add_argument('--g108', action='store_true', help='DSP-4 object commands')
    parser.add_argument('--g107', action='store_true', help='DSP-4 command transfers')
    parser.add_argument('--g106', action='store_true', help='DSP-4 board detection')
    parser.add_argument('--g105', action='store_true', help='ST010 fixed ROM pages')
    parser.add_argument('--g105-pair', action='store_true', help='build G25, G98, G104 and G105 benchmarks')
    parser.add_argument('--g104', action='store_true', help='ST010 player and persistence')
    parser.add_argument('--g103', action='store_true', help='ST010 system integration')
    parser.add_argument('--g102', action='store_true', help='ST010 racing commands')
    parser.add_argument('--g101', action='store_true', help='ST010 vector arithmetic')
    parser.add_argument('--g100', action='store_true', help='ST010 command protocol')
    parser.add_argument('--g99', action='store_true', help='ST010 board and bus')
    parser.add_argument('--g98', action='store_true', help='build the player with OBC-1 ROM pages')
    parser.add_argument('--g98-pair', action='store_true', help='build G25, G89, G97 and G98 benchmarks')
    parser.add_argument('--g97', action='store_true', help='build OBC-1 and Scope player')
    parser.add_argument('--g96', action='store_true', help='Integrated Scope and OBC-1 play')
    parser.add_argument('--g95', action='store_true', help='Browser Scope controls')
    parser.add_argument('--g94', action='store_true', help='Scope counter latch')
    parser.add_argument('--g93', action='store_true', help='Super Scope report')
    parser.add_argument('--g92', action='store_true', help='OBC-1 DMA')
    parser.add_argument('--g91', action='store_true', help='OBC-1 sprite tables')
    parser.add_argument('--g90', action='store_true', help='probe the OBC-1 memory map')
    parser.add_argument('--g89', action='store_true', help='build the DSP-2 player with mapped ROM')
    parser.add_argument('--g89-pair', action='store_true', help='build G25, G82, G88 and G89 benchmarks')
    parser.add_argument('--g88', action='store_true', help='build the experimental DSP-2 player')
    parser.add_argument('--g87', action='store_true', help='trace DSP-2 integration')
    parser.add_argument('--g86', action='store_true', help='test DSP-2 scaling and multiply')
    parser.add_argument('--g85', action='store_true', help='verify DSP-2 bitmap operations')
    parser.add_argument('--g84', action='store_true', help='probe DSP-2 transfers')
    parser.add_argument('--g83', action='store_true', help='probe DSP-2 ports')
    parser.add_argument('--g82', action='store_true', help='build the Sharp S-RTC player with mapped ROM')
    parser.add_argument('--g82-pair', action='store_true', help='build G25, G76, G81 and G82 benchmarks')
    parser.add_argument('--g81', action='store_true', help='build the experimental Sharp S-RTC player')
    parser.add_argument('--g80', action='store_true', help='trace S-RTC integration')
    parser.add_argument('--g79', action='store_true', help='probe the Sharp calendar')
    parser.add_argument('--g78', action='store_true', help='probe Sharp serial protocol')
    parser.add_argument('--g77', action='store_true', help='probe Sharp S-RTC ExHiROM mapping')
    parser.add_argument('--g76', action='store_true', help='build the SPC7110 player with mapped ROM')
    parser.add_argument('--g76-pair', action='store_true', help='build G25, G67, G75 and G76 benchmarks')
    parser.add_argument('--g75', action='store_true', help='build the experimental SPC7110 player')
    parser.add_argument('--g74', action='store_true', help='replay generated SPC7110 cartridges')
    parser.add_argument('--g73', action='store_true', help='probe SPC7110 clock')
    parser.add_argument('--g72', action='store_true', help='probe SPC7110 timed transfers')
    parser.add_argument('--g71', action='store_true', help='probe SPC7110 decoding')
    parser.add_argument('--g70', action='store_true', help='probe SPC7110 arithmetic')
    parser.add_argument('--g69', action='store_true', help='probe SPC7110 data ports')
    parser.add_argument('--g68', action='store_true', help='probe SPC7110 mapping and SRAM')
    parser.add_argument('--g67', action='store_true', help='build the player with mapped S-DD1 ROM reads')
    parser.add_argument('--g67-pair', action='store_true', help='build G25, G60, G66 and G67 benchmarks')
    parser.add_argument('--g66', action='store_true', help='build the player with experimental S-DD1 support')
    parser.add_argument('--g65', action='store_true', help='build the S-DD1 replay probe')
    parser.add_argument('--g64', action='store_true', help='build the S-DD1 streaming DMA probe')
    parser.add_argument('--g63', action='store_true', help='build the S-DD1 DMA selection probe')
    parser.add_argument('--g62', action='store_true', help='build the isolated S-DD1 decoder')
    parser.add_argument('--g61', action='store_true', help='build the S-DD1 board probe')
    parser.add_argument('--g60', action='store_true', help='build the player with CX4 ROM pages and wait batching')
    parser.add_argument('--g60-pair', action='store_true', help='build G25, G52, G59 and G60 benchmarks')
    parser.add_argument('--g59', action='store_true', help='build the player with experimental CX4 support')
    parser.add_argument('--g58', action='store_true', help='build the CX4 integration probe')
    parser.add_argument('--g57', action='store_true', help='build the CX4 DMA and interrupt probe')
    parser.add_argument('--g56', action='store_true', help='build the timed CX4 probe')
    parser.add_argument('--g55', action='store_true', help='build the CX4 cache probe')
    parser.add_argument('--g54', action='store_true', help='build the isolated CX4 instruction probe')
    parser.add_argument('--g53', action='store_true', help='build the CX4 host probe and G52 controls')
    parser.add_argument('--g52', action='store_true', help='build the player with faster SA-1 bus access')
    parser.add_argument('--g52-pair', action='store_true', help='build G25, G42, G51 and G52 benchmark modules')
    parser.add_argument('--g51', action='store_true', help='build the player with experimental SA-1 support')
    parser.add_argument('--g50', action='store_true', help='build the instrumented SA-1 system probe and G42 controls')
    parser.add_argument('--g49', action='store_true', help='build the SA-1 character conversion probe and G42 controls')
    parser.add_argument('--g48', action='store_true', help='build the SA-1 DMA probe and G42 controls')
    parser.add_argument('--g47', action='store_true', help='build the SA-1 arithmetic and bitstream probe and G42 controls')
    parser.add_argument('--g46', action='store_true', help='build the SA-1 interrupts and timer probe and G42 controls')
    parser.add_argument('--g45', action='store_true', help='build the timed SA-1 probe and G42 controls')
    parser.add_argument('--g44', action='store_true', help='build the SA-1 instruction probe and G42 controls')
    parser.add_argument('--g43', action='store_true', help='build the SA-1 host probe and G42 controls')
    parser.add_argument('--g42', action='store_true', help='build the player with direct DSP-1 ROM reads')
    parser.add_argument('--g42-pair', action='store_true', help='build G25, G34, G41 and G42 benchmark modules')
    parser.add_argument('--g41', action='store_true', help='build the player with experimental DSP-1 support')
    parser.add_argument('--g40', action='store_true', help='build DSP-1 system probes and G34 controls')
    parser.add_argument('--g39', action='store_true', help='build DSP-1 projection probes and G34 controls')
    parser.add_argument('--g38', action='store_true', help='build DSP-1 transform probes and G34 controls')
    parser.add_argument('--g37', action='store_true', help='build DSP-1 arithmetic probes and G34 controls')
    parser.add_argument('--g36', action='store_true', help='build timed DSP-1 probes and G34 controls')
    parser.add_argument('--g35', action='store_true', help='build isolated DSP-1 probes and G34 controls')
    parser.add_argument('--g34', action='store_true', help='build the player with batched Super FX execution')
    parser.add_argument('--g34-pair', action='store_true', help='compare G33 and G34 with matching profiler symbols')
    parser.add_argument('--g33', action='store_true', help='build the player with later Super FX boards')
    parser.add_argument('--g32', action='store_true', help='build the public player with original Super FX support')
    parser.add_argument('--g32-pair', action='store_true', help='compare G25 and G32 on ordinary cartridges')
    parser.add_argument('--g31', action='store_true', help='build the isolated MARIO integration player')
    parser.add_argument('--g30', action='store_true', help='build the isolated MARIO pixel interpreter')
    parser.add_argument('--g30-pair', action='store_true', help='build G29 and G30 pixel players')
    parser.add_argument('--g29', action='store_true', help='build the isolated timed MARIO interpreter')
    parser.add_argument('--g29-pair', action='store_true', help='build the G28 control and G29 timed interpreter')
    parser.add_argument('--g28', action='store_true', help='build the isolated GSU interpreter')
    parser.add_argument('--g28-pair', action='store_true', help='build the G27 control and G28 interpreter')
    parser.add_argument('--g27', action='store_true', help='build the isolated MARIO board development player')
    parser.add_argument('--g27-pair', action='store_true', help='build the G26 control and G27 development player')
    parser.add_argument('--g26', action='store_true', help='build the player with cartridge device support')
    parser.add_argument('--g26-pair', action='store_true', help='build G25, G26 and an isolated test device')
    parser.add_argument('--g22', action='store_true', help='build the player with native SNES mouse ports')
    parser.add_argument('--g21', action='store_true', help='build the player with touch pointing and button mappings')
    parser.add_argument('--g20', action='store_true', help='build the player with direct mouse pointing')
    parser.add_argument('--g19', action='store_true', help='build the G18 player with fast mapped CPU reads')
    parser.add_argument('--g19-pair', action='store_true', help='build isolated G18 and G19 sites for comparison')
    parser.add_argument('--g18', action='store_true', help='build the G17 player with scanline priority reuse')
    parser.add_argument('--g18-pair', action='store_true', help='build isolated G17 and G18 sites for comparison')
    parser.add_argument('--g17', action='store_true', help='build the G16 player with decoded palette caching')
    parser.add_argument('--g17-pair', action='store_true', help='build isolated G16 and G17 sites for comparison')
    parser.add_argument('--g16', action='store_true', help='build the G15 player with empty sprite group skipping')
    parser.add_argument('--g16-pair', action='store_true', help='build isolated G15 and G16 sites for comparison')
    parser.add_argument('--g15', action='store_true', help='build the G14 player with fast forced blank')
    parser.add_argument('--g15-pair', action='store_true', help='build isolated G14 and G15 sites for comparison')
    parser.add_argument('--g14', action='store_true', help='build the G13 player with bulk rewind snapshots')
    parser.add_argument('--g14-pair', action='store_true', help='build isolated G13 and G14 sites for comparison')
    parser.add_argument('--g13', action='store_true', help='build the optimized G12 player with CPU access shortcuts')
    parser.add_argument('--g13-pair', action='store_true', help='build isolated G12 and G13 sites for comparison')
    parser.add_argument('--g12', action='store_true', help='build the G11 player with compatibility fixes')
    parser.add_argument('--g11', action='store_true', help='build the worker player with saves and playback tools')
    parser.add_argument('--g10', action='store_true', help='build the G9 batch pair with worker scheduling')
    parser.add_argument('--g9', action='store_true', help='build the interpreter comparison matrix')
    parser.add_argument('--timing', choices=('sound', 'fast'), help='SPC/DSP only or include event clock and WAI')
    parser.add_argument('--interpreter', choices=('loop', 'batch'),
                        help='build a paired G8 fast site with the selected CPU loop')
    for key in bus.PPU_FLAGS:
        parser.add_argument('--' + key, action='store_true', help='enable ' + bus.PPU_FLAGS[key])
    args = parser.parse_args()
    ppu = tuple(key for key in bus.PPU_FLAGS if getattr(args, key))
    if args.brightness and args.video not in ('compact', 'rgba'):
        parser.error('--brightness needs --video compact or --video rgba')
    options = tuple(key for key in bus.FLAGS if getattr(args, key))
    if args.span and not args.bus:
        parser.error('--span requires --bus')
    stages = [f'g{n}' for n in range(2, 10) if getattr(args, f'g{n}')]
    players = [n for n in (*range(10, 23), 26, 27, 28, 29, 30, 31, 32, 33, 34, 41, 42, 51, 52, 59, 60, 66, 67, 75, 76, 81, 82, 88, 89, 97, 98, 104, 105, 113, 114, 123, 124) if getattr(args, f'g{n}')]
    pairs = [n for n in (*range(13, 20), 26, 27, 28, 29, 30, 32, 34, 42, 52, 60, 67, 76, 82, 89, 98, 105, 114, 124) if getattr(args, f'g{n}_pair')]
    probes = [n for n in (*range(35, 41), *range(43, 51), *range(53, 59), 61, 62, 63, 64, 65, 68, 69, 70, 71, 72, 73, 74, 77, 78, 79, 80, 83, 84, 85, 86, 87, 90, 91, 92, 93, 94, 95, 96, 99, 100, 101, 102, 103, 106, 107, 108, 109, 110, 111, 112, 115, 116, 117, 118, 119, 120, 121, 122, 125, 126, 130, 131, 133, 134, 135, 136, 140, 141, 143, 144, 145, 153, 154) if getattr(args, f'g{n}')]
    selections = len(stages + players + pairs + probes) + args.league + args.lab + args.overall + args.overall_g18 + args.profile
    if selections > 1:
        parser.error('choose one matrix')
    if selections:
        if (options or ppu or args.variant or args.video or args.mode1 or args.scanlines
                or args.events or args.simd or args.timing or args.interpreter):
            parser.error('matrix builds select their own options')
    timing = bus.TIMING[args.timing][1] if args.timing else ()
    if args.league:
        out = ROOT / 'build/league/probe'
        out.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory() as tmp:
            simd_site(Path(tmp), 'full', bus.FAST, 'batch', version=76, league_trace=True)
            for file in ('player.wasm','player-simd.wasm'):
                shutil.copyfile(Path(tmp) / file,out / file)
    elif probes:
        # No playable site or browser save storage for an incomplete device.
        milestone = probes[0]
        baseline = 134 if milestone >= 135 else 124 if milestone >= 125 else 114 if milestone >= 115 else 105 if milestone >= 106 else 98 if milestone >= 99 else 89 if milestone >= 90 else 82 if milestone >= 83 else 76 if milestone >= 77 else 67 if milestone >= 68 else 60 if milestone >= 61 else 52 if milestone >= 53 else 42 if milestone >= 43 else 34
        builds = [(baseline, f'g{baseline}'), (milestone, 'probe')]
        if milestone >= 145:
            builds = [(milestone, 'probe')]
        if milestone == 144:
            builds.append((144, 'trace'))
        for version, name in builds:
            out = ROOT / f'build/g{milestone}' / name
            if 95 <= version <= 96:
                worker_site(out, version)
                continue
            out.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory() as tmp:
                simd_site(Path(tmp), 'full', bus.FAST, 'batch', version=version,
                          profile=version in (133, 143, 153), st018_trace=name == 'trace')
                if version in (133,143,153):
                    shutil.copyfile(Path(tmp) / 'named-simd.wasm', out / 'named-simd.wasm')
                for file in ('player.wasm', 'player-simd.wasm'):
                    shutil.copyfile(Path(tmp) / file, out / file)
    elif players:
        site = ROOT / (f'build/g{players[0]}/site' if 27 <= players[0] <= 31 else 'build/site')
        if players[0] >= 41:
            worker_site(ROOT / 'build/g41/g34', 34)
        if players[0] >= 51:
            worker_site(ROOT / 'build/g51/g42', 42)
        if players[0] >= 59:
            worker_site(ROOT / 'build/g59/g52', 52)
        if players[0] >= 66:
            worker_site(ROOT / 'build/g66/g60', 60)
        if players[0] >= 75:
            worker_site(ROOT / 'build/g75/g67', 67)
        if players[0] >= 81:
            worker_site(ROOT / 'build/g81/g76', 76)
        if players[0] >= 88:
            worker_site(ROOT / 'build/g88/g82', 82)
        if players[0] >= 97:
            worker_site(ROOT / 'build/g97/g89', 89)
        if players[0] >= 104:
            worker_site(ROOT / 'build/g104/g98', 98)
        if players[0] >= 113:
            worker_site(ROOT / 'build/g113/g105', 105)
        if players[0] >= 123:
            worker_site(ROOT / 'build/g123/g114', 114)
        worker_site(site, players[0])
    elif pairs:
        version = pairs[0]
        root = ROOT / f'build/g{version}'
        if args.g26_pair:
            worker_site(root / 'fixture', version, test_device=True)
        profile_pair = version in (34, 42, 52, 60, 67, 76, 82, 89, 98, 105, 114, 124)
        if profile_pair:
            worker_site(root / 'g25', 25)
        if args.g124_pair:
            worker_site(root / 'g114', 114)
        if args.g114_pair:
            worker_site(root / 'g105', 105)
        if args.g105_pair:
            worker_site(root / 'g98', 98)
        if args.g98_pair:
            worker_site(root / 'g89', 89)
        if args.g89_pair:
            worker_site(root / 'g82', 82)
        if args.g82_pair:
            worker_site(root / 'g76', 76)
        if args.g76_pair:
            worker_site(root / 'g67', 67)
            for change in ('both', 'colors'):
                simd_site(root / change, 'full', bus.FAST, 'batch', version=76, spc_trial=change)
        if args.g67_pair:
            worker_site(root / 'g60', 60)
            with TemporaryDirectory() as tmp:
                simd_site(Path(tmp), 'full', bus.FAST, 'batch', version=67, sdd1_trace=True)
                probe = root / 'probe'
                probe.mkdir(parents=True, exist_ok=True)
                for file in ('player.wasm', 'player-simd.wasm'):
                    shutil.copyfile(Path(tmp) / file, probe / file)
        if args.g60_pair:
            worker_site(root / 'g52', 52)
        if args.g52_pair:
            worker_site(root / 'g42', 42)
        if args.g42_pair:
            worker_site(root / 'g34', 34)
        previous = 25 if args.g32_pair else version - 1
        worker_site(root / f'g{previous}', previous, profile=profile_pair)
        worker_site(root / 'site', version, profile=profile_pair,
                    line_probe=root / 'lines.wasm' if args.g15_pair else None,
                    scalar_trial=root / 'scalar-trial.wasm' if args.g18_pair else None)
    elif args.overall_g18:
        from lab.render import compile_player
        root = ROOT / 'build/overall-g18'
        build(root / 'stock')
        worker_site(root / 'g18', 18, profile=True)
        compile_player('split', g18=True, dest=root / 'split')
    elif args.overall:
        build(ROOT / 'build/overall/stock')
        worker_site(ROOT / 'build/overall/g12', 12)
    elif args.profile:
        worker_site(ROOT / 'build/profile', 12, profile=True)
    elif args.g2:
        experiments.matrix(build)
    elif stages:
        bus.matrix(build, stages[0])
    elif args.interpreter:
        if (options or ppu or args.variant or args.video or args.mode1 or args.scanlines
                or args.events or args.simd or args.timing):
            parser.error('--interpreter includes --simd full --timing fast')
        simd_site(ROOT / 'build/site', 'full', bus.FAST, args.interpreter)
    elif args.simd:
        if options or ppu or args.variant or args.video or args.mode1 or args.scanlines or args.events:
            parser.error('--simd selects its own G6 hybrid configuration')
        simd_site(ROOT / 'build/site', args.simd, timing)
    elif args.lab:
        for name in ('stock', 'mode1', 'events', 'both'):
            build(ROOT / 'build/lab' / name, name in ('mode1', 'both'),
                  name in ('events', 'both'), lab=True)
    else:
        build(ROOT / 'build/site', args.mode1, args.events, variant=args.variant or 'stock',
              options=options, video=args.video or 'stock', ppu=ppu, scanlines=args.scanlines,
              timing=timing)
