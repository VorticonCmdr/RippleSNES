"""G33 board, clock and optional hardware poll-counter comparisons."""
import argparse
import csv
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from compatibility import ROOT
from gsu_native import build_probe


def compare(model, pixels, output):
    with (ROOT / 'checks/gsu-v4-speed.csv').open() as f:
        header, *data = csv.reader(f)
    rows = [r for r in data if int(r[0]) == model and bool(r[2]) == pixels]
    lines = output.splitlines()
    assert len(lines) == 8 * 28 and len(rows) == (57 if pixels else 78)
    errors, ratios = [], []
    for i, mode in enumerate(header[3:]):
        title = lines[28 * i]
        assert mode.split('_')[0].upper() in title and 'VC04' in title
        assert ('CACHE ON' in title) == ('cache' in mode)
        assert ('MS1' in title) == ('MS1' in mode)
        for j, (_, name, depth, *counts) in enumerate(rows):
            line = lines[i * 28 + 2 + pixels + j // 3]
            if pixels:
                assert line[:14].strip() == name and int(depth) == 2 << (j % 3)
                offset = 14 + 5 * (j % 3)
            else:
                start = 11 * (j % 3)
                assert line[start:start+6].strip() == name
                offset = start + 6
            actual = int(line[offset:offset+4], 16)
            assert 4 < actual < 0xffff
            if not counts[i]:
                # No GSU-2 screenshot for this setting.
                assert model == 2 and pixels and mode == '10MHz_MS1'
                continue
            expected = int(counts[i], 16)
            error = abs(expected - actual)
            errors.append(error)
            ratios.append(error / expected)
            # Bound the remaining shared-bus residuals separately.
            limit = 10
            if pixels:
                limit = 60
                if name == 'PLOT #A6 TILE' and depth == '2':
                    limit = 220
                if name == 'PLOT8#A8 RPIX' and depth != '2':
                    limit = 1900
            if error > limit or ratios[-1] > (0.07 if pixels else 0.01):
                raise SystemExit(f'GSU-{model} {mode} {name} {depth} expected {expected:04X}, got {actual:04X}')
    print(f'GSU-{model} {"pixels" if pixels else "instructions"}: {len(errors)} counters, '
          f'{sum(e <= 3 for e in errors)} within 3, {sum(e <= 10 for e in errors)} within 10, '
          f'max {max(errors)} counts, max relative {max(ratios):.2%}', flush=True)


parser = argparse.ArgumentParser()
parser.add_argument('--batch', action='store_true')
parser.add_argument('--dsp1', action='store_true', help='exercise G36 mixed-device dispatch')
parser.add_argument('--speed', type=Path, help='local paulb-nl/sfx_speed_test/SuperFX.sfc')
args = parser.parse_args()
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    binary = build_probe(work, None, timed=True, pixels=True, variants=True,
                         batch=args.batch or args.dsp1, dsp1=args.dsp1)
    subprocess.run([binary], check=True, timeout=60)
    if args.speed:
        rom = args.speed.read_bytes()
        if hashlib.sha256(rom).hexdigest() != '673c6dd048b74f7d2d38a8f35b26f3705ca03064f98dc792bea7d13734dfea83':
            raise SystemExit('Expected the speed test from b9df23f310ca94346f6720ff4729832d4f336ea5')
        # Map.cfg links the public binary at $80:8000. Only 1CA mirrors
        # ROM there. Measure the common VC04 engine on that bus and
        # compare against both sets of captures. The 1CB map itself is
        # exercised separately by the native probes and Doom.
        image = bytearray(rom * 8)
        image[0x7fbd] = 6
        image[0x7fd6:0x7fd9] = bytes([0x15, 10, 0])
        image[0x7fda] = 0x33
        fixture = work / 'speed.sfc'
        fixture.write_bytes(image)
        for mode in ('speed', 'pixels'):
            output = subprocess.check_output([binary, fixture, mode], text=True, timeout=90)
            for model in (1, 2):
                compare(model, mode == 'pixels', output)
