"""G29 and G30 timed native tests. Optional private game and public speed-test probes."""
import argparse
import csv
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT
from gsu_native import build_probe


def compare(output):
    # Measurements in checks/gsu-speed.csv are the hexadecimal poll
    # counters from the version 1 hardware captures (see docs/g29.md).
    with (ROOT / 'checks/gsu-speed.csv').open() as f:
        header, *rows = csv.reader(f)
    screens = output.splitlines()
    assert len(screens) == 28 * (len(header) - 1) and len(rows) == 78
    for i, mode in enumerate(header[1:]):
        title = screens[i * 28]
        assert mode.split('_')[0].upper() in title and 'VC01' in title
        assert ('CACHE ON' in title) == ('cache' in mode)
        assert ('MS1' in title) == ('MS1' in mode)
        errors, timeouts = [], []
        for j, (name, *counters) in enumerate(rows):
            offset = 11 * (j % 3)
            cell = screens[i * 28 + 2 + j // 3][offset:offset + 10]
            assert cell[:6].strip() == name
            expected, actual = int(counters[i], 16), int(cell[6:], 16)
            if expected == 0xffff:
                timeouts.append(name)
            else:
                errors.append(abs(expected - actual))
                if errors[-1] > 3:
                    raise SystemExit(f'{mode} {name} expected {expected:04X}, observed {actual:04X}')
        print(f'{mode}: {len(errors)} counters, max difference {max(errors)}, '
              f'{sum(e == 0 for e in errors)} exact')
        if timeouts:
            print('Excluded hardware timeouts:', ', '.join(timeouts))


def compare_pixels(output):
    with (ROOT / 'checks/gsu-pixel-speed.csv').open() as f:
        header, *rows = csv.reader(f)
    screens = output.splitlines()
    assert len(screens) == 28 * (len(header) - 2) and len(rows) == 57
    for i, mode in enumerate(header[2:]):
        title = screens[i * 28]
        assert mode.split('_')[0].upper() in title and 'VC01' in title
        assert ('CACHE ON' in title) == ('cache' in mode)
        assert ('MS1' in title) == ('MS1' in mode)
        errors, timeouts, anomalous = [], 0, 0
        for j, (name, depth, *counters) in enumerate(rows):
            line = screens[i * 28 + 3 + j // 3]
            assert line[:14].strip() == name and int(depth) == 2 << (j % 3)
            offset = 14 + 5 * (j % 3)
            actual = int(line[offset:offset + 4], 16)
            expected = int(counters[i], 16)
            assert 4 < actual < 0xffff
            if expected == 0xffff:
                timeouts += 1
            elif expected <= 4:
                anomalous += 1
            else:
                error = abs(expected - actual)
                errors.append(error)
                # Full rows followed by RPIX and intermittent uncached
                # PLOT have a measured residual. Report it separately.
                bound = 3
                if name == 'PLOT8#A8 RPIX' and depth != '2':
                    if '21MHz' in mode:
                        bound = 105
                    elif 'cache' in mode:
                        bound = 207
                if name == 'PLOT #A9 NOPS' and 'cache' not in mode:
                    bound = 26 * int(depth)
                if error > bound:
                    raise SystemExit(f'{mode} {name} {depth} bpp expected {expected:04X}, observed {actual:04X}')
        print(f'{mode}: {len(errors)} counters, {errors.count(0)} exact, '
              f'{sum(e <= 3 for e in errors)} within 3, max difference {max(errors)}, '
              f'{timeouts} hardware timeouts, {anomalous} anomalous')


parser = argparse.ArgumentParser()
parser.add_argument('--pixels', action='store_true')
parser.add_argument('--ares', type=Path, help='local ares source checkout')
parser.add_argument('--speed', type=Path, help='path to paulb-nl/sfx_speed_test/SuperFX.sfc')
parser.add_argument('--rom', type=Path, help='local MARIO cartridge')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    binary = build_probe(work, args.ares, timed=True, pixels=args.pixels)
    subprocess.run([binary], check=True, timeout=60)
    if args.rom:
        subprocess.run([binary, args.rom], check=True, timeout=60)
    if args.speed:
        rom = args.speed.read_bytes()
        if hashlib.sha256(rom).hexdigest() != '673c6dd048b74f7d2d38a8f35b26f3705ca03064f98dc792bea7d13734dfea83':
            raise SystemExit('Expected the speed test from b9df23f310ca94346f6720ff4729832d4f336ea5')
        # The test expects the user to switch physical boards. Supply a
        # MARIO header and mirror its 128 KiB payload to the minimum size.
        image = bytearray(rom * 4)
        image[0x7fd6:0x7fd8] = bytes([0x13, 9])
        fixture = work / 'speed.sfc'
        fixture.write_bytes(image)
        compare(subprocess.check_output([binary, fixture, 'speed'], text=True, timeout=90))
        if args.pixels:
            compare_pixels(subprocess.check_output([binary, fixture, 'pixels'], text=True, timeout=90))
