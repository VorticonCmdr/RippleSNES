"""G39 camera calibration, command aliases and continuous raster streams."""
from itertools import product
import random

from dsp1_math import compare_stream

CAMERA = (100, -200, 512, 256, 256, 4000, 10000)


def cases():
    # Nominal command delays. Each sequence starts with a cleared camera.
    for bank in range(0, 64, 16):
        yield bank + 2, CAMERA, (0, -180, 371, -875), [6, 11, 2, 2, 3, 3, 4, 839, 2, 10, 5, 5]
        yield bank + 6, (123, -99, 20), (0, 0, 0), [6, 12, 4, 596, 3, 2, 4]
        yield bank + 14, (24, 37), (0, 0), [6, 11, 203, 4, 4]
    # Two full rows, then substitute $8000 for D of the third row.
    yield 10, (32767,), [0] * 11 + [None], [6, 211] + [3, 3, 3, 200] * 2 + [3, 3, 3, 7]


def cameras(rng):
    # Sweep both clipping boundaries for all 16 height exponents. A
    # zero eye distance holds height fixed when changing the tilt.
    for level in range(16):
        for tilt in range(14514, 14567):
            for sign in (-1, 1):
                yield (0, 0, 16384 >> level, 0, -32768, 0, sign * tilt)
    for x, y, a, tilt in product((0, 1, -1, 16384, -16384, 32767, -32768), repeat=4):
        yield (x, y, x, 0, y, a, tilt)
    for _ in range(4096):
        yield tuple(rng.randrange(-32768, 32768) for _ in range(7))


def compare_projection(binary, oracle):
    rng = random.Random(39)
    rows = []
    for i, camera in enumerate(cameras(rng)):
        bank = 16 * (i % 4)
        v = tuple(rng.randrange(-32768, 32768) for _ in range(3))
        rows.extend([(2 + bank, camera, 4), (6 + bank, v, 3), (14 + bank, v[:2], 2)])
    # Directed tests for unequal exponents and the object almost at the eye.
    for x, y, z in [(0, 0, 0), (-16, 16384, 1000), (-32768, 0, 1), (1, -1, 0)]:
        rows.extend([(2, (0, 0, 0, 1024, 1024, 0, 0), 4), (6, (x, y, z), 3)])
    n = compare_stream(binary, oracle, rows)
    print(f'PASS {len(rows)} camera, project and target commands, {n} bytes matched', flush=True)

    # Read a complete frame of rows and abort on the following D. Restart
    # immediately without reconfiguring the camera, crossing signed wrap.
    rows = []
    setups = [CAMERA, (0,) * 7, (0, 0, 16384, 0, 512, 0, -14516)]
    setups.extend(tuple(rng.randrange(-32768, 32768) for _ in range(7)) for _ in range(61))
    for camera in setups:
        rows += [(2, camera, 4), (10, (-192,), 224 * 4 + 3),
                 (10, (32700,), 239 * 4 + 3), (14, (24, 37), 2)]
    n = compare_stream(binary, oracle, rows)
    print(f'PASS {len(setups)*2} streams, {len(setups)*(224+239)} full rows, '
          f'{n} bytes including stops and camera checks matched', flush=True)
