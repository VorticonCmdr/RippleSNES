"""G38 transform timings, aliases and stateful Snes9x comparisons."""
from itertools import product
import random
from dsp1_math import compare_stream

# The $3x aliases select A. All command numbers include the bank.
BANKS = (
    ((0x01, 0x05, 0x31, 0x35), (0x0d, 0x09, 0x3d, 0x39), (0x03, 0x33), (0x0b, 0x3b)),
    ((0x11, 0x15), (0x1d, 0x19), (0x13,), (0x1b,)),
    ((0x21, 0x25), (0x2d, 0x29), (0x23,), (0x2b,)),
)


def cases():
    # Each timing case starts at reset. Uninitialized banks must return zero.
    v = (12000, -7000, 3100)
    for setup, objective, subjective, scalar in BANKS:
        for op in setup:
            yield op, (32767, 16384, 0, 0), (), [6, 13, 4, 4, 137]
        for op in objective:
            yield op, v, (0, 0, 0), [6, 14, 4, 7, 5, 5, 4]
        for op in subjective:
            yield op, v, (0, 0, 0), [6, 13, 4, 7, 5, 5, 4]
        for op in scalar:
            yield op, v, (0,), [6, 15, 4, 7, 4]
    for op in (0x1c, 0x3c):
        for inputs, outputs in [
            ((0, 0, 0, *v), (11998, -7000, 3098)),
            ((1000, 2000, 3000, *v), (10482, -6314, 7283)),
            ((123, 4567, -8901, 32767, 32767, -32768), (-15442, 4625, -26587)),
        ]:
            yield op, inputs, outputs, [6, 13, 3, 2, 2, 2, 107, 6, 2, 4]
    for op in (0x14, 0x34):
        for inputs, outputs in [
            ((0, 0, 0, *v), (11999, -7000, 3100)),
            ((1000, 2000, 3000, *v), (14743, -1310, 4251)),
            ((0, 16384, 0, *v), (32767, 9384, -29667)),
            ((-32768,) * 6, (-1, 0, 0)),
        ]:
            yield op, inputs, outputs, [6, 14, 2, 2, 2, 2, 406, 2, 4, 4]


def matrices(rng):
    # After each write exercise the changed bank and both untouched banks.
    edges = (-32768, -16384, -1, 0, 1, 16384, 32767)
    rows = list(product(edges, repeat=4))
    rows.extend(tuple(rng.randrange(-32768, 32768) for _ in range(4)) for _ in range(4096))
    for i, row in enumerate(rows):
        setup = BANKS[i % 3][0]
        yield setup[(i // 3) % len(setup)], row, 0
        v = tuple(rng.randrange(-32768, 32768) for _ in range(3))
        for _, objective, subjective, scalar in BANKS:
            for aliases, count in [(objective, 3), (subjective, 3), (scalar, 1)]:
                yield aliases[i % len(aliases)], v, count


def rotations(rng, op):
    angles = (-32768, -16384, -1, 0, 1, 16384, 32767)
    # Exercise zero rates separately in C. The reference scales using a
    # finite lookup table that need not cover degenerate zero products.
    rates = [(0, 0, 0), (1, -1, 1)] if op == 0x1c else [(137, -197, 0), (7, -3, 1)]
    for triple in product(angles, repeat=3):
        for v in [*rates, (32767, -32768, 32767), (-32768,) * 3]:
            yield op, (*triple, *v), 3
    for _ in range(8192):
        yield op, tuple(rng.randrange(-32768, 32768) for _ in range(6)), 3


def compare_transforms(binary, oracle):
    rng = random.Random(38)
    for name, stream in [('banks', matrices(rng)), ('polar', rotations(rng, 0x1c)),
                         ('gyrate', rotations(rng, 0x14))]:
        rows = list(stream)
        if name != 'banks':
            rows += [(op + 0x20, inputs, n) for op, inputs, n in rows]
        size = compare_stream(binary, oracle, rows)
        print(f'PASS {name} {len(rows)} commands, {size} bytes, zero Snes9x errors', flush=True)
