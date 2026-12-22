"""Known-answer timing cases and the optional G37 Snes9x comparison."""
from itertools import product
import random
import subprocess


def cases():
    # Nominal command, input and output delays from Book II. Answers checked
    # against the pinned Snes9x adapter. See docs/g37.md for revision limits.
    for op in (0x10, 0x30):
        for inputs, outputs in [
            ((0, -1), (32767, 47)), ((1, -32768), (32767, -32753)),
            ((-1, 0), (-16384, 16)), ((-16384, -1), (-16384, 3)),
            ((16384, 0), (32767, 1)), ((16385, 0), (32766, 1)),
            ((-32768, 0), (-16384, 1)), ((12345, -2), (21744, 4)),
        ]:
            yield op, inputs, outputs, [6, 13, 73, 2, 4]

    for op in (0x04, 0x24):
        for inputs, outputs in [
            ((0, 32767), (0, 32766)), ((-1, 32767), (-2, 32766)),
            ((113, -32768), (-354, -32767)), ((226, -32768), (-709, -32767)),
            ((16384, 16384), (16383, 0)), ((32767, -32768), (-3, 32767)),
            ((-32768, -32768), (0, -32768)), ((4660, 13398), (5788, 12083)),
        ]:
            yield op, inputs, outputs, [6, 12, 34, 3, 4]

    for op in (0x0c, 0x2c):
        for inputs, outputs in [
            ((-1, -32768, 32767), (32767, 32764)),
            ((8192, 32767, 32767), (-19198, 0)),
            ((4660, 10000, -20000), (377, -22358)),
        ]:
            yield op, inputs, outputs, [6, 12, 3, 37, 2, 4]

    for op in (0x18, 0x38):
        for v in [(0, 0, 0, 1), (300, 400, 0, 500), (-32768,) * 4,
                  (32767, 32767, 32767, 0), (128, 128, 0, 0)]:
            x, y, z, r = v
            value = (x * x + y * y + z * z - r * r) // 32768 + (op == 0x38)
            yield op, v, [value], [6, 12, 4, 4, 8, 4]

    for v, value in [
        ((0, 0, 0), 0), ((3, 4, 12), 12), ((300, 400, 0), 499),
        ((0, 0, 10000), 9999), ((6000, 0, 0), 5997), ((32600, 0, 0), 32598),
        ((-32768, 0, 0), 23831), ((-32768, -32768, 0), 0),
        ((32767, 32767, 32767), 32763),
        # Knot 17 distinguishes the DSP-1B target from the earlier odd-knot
        # interpolation bug. Knot 18 is the adjacent even control.
        ((4096, 16384, 0), 16887), ((4096, 4096, 16384), 17377),
    ]:
        yield 0x28, v, [value], [6, 15, 4, 127, 4]


def corpus():
    rng = random.Random(37)
    edges = (-32768, -32767, -16384, -1, 0, 1, 16384, 32767)
    words = range(-32768, 32768)
    for op, count, outputs in [(0x10, 2, 2), (0x04, 2, 2), (0x0c, 3, 2),
                               (0x18, 4, 1), (0x28, 3, 1)]:
        rows = list(product(edges, repeat=count))
        rows += [tuple(rng.randrange(-32768, 32768) for _ in range(count)) for _ in range(4096)]
        if op == 0x10:
            rows.extend((x, 0) for x in words)
        elif op == 0x04:
            rows.extend((a, -32768) for a in words)
        elif op == 0x28:
            rows.extend((x, 0, 0) for x in words)
        yield op, rows, outputs
        if op != 0x28:
            yield op + 0x20, rows, outputs


def compare_stream(binary, oracle, rows):
    # The transaction number replaces the timestamp for both bus adapters.
    # Preserve state within a stream, including write-only bank updates.
    request = ''.join(
        f'{i} W {op}\n' +
        ''.join(f'{i} W {x & 255}\n{i} W {(x >> 8) & 255}\n' for x in inputs) +
        f'{i} D 0\n' * (2 * count) +
        (f'{i} W 0\n{i} W 128\n' if op == 0x0a else '')
        for i, (op, inputs, count) in enumerate(rows))
    expected = subprocess.check_output([oracle], input='0 R 0\n' + request,
                                       text=True, timeout=60).splitlines()
    actual = subprocess.check_output([binary, '--vectors'], input=request,
                                     text=True, timeout=60).splitlines()
    assert len(actual) == len(expected) == sum(2 * n for _, _, n in rows)
    errors = [i for i, pair in enumerate(zip(expected, actual)) if pair[0] != pair[1]]
    if errors:
        i = errors[0]
        op, inputs, _ = rows[int(expected[i].split()[0])]
        raise AssertionError(f'${op:02X} {len(errors)} byte errors, first for '
                             f'{inputs}: expected {expected[i]}, got {actual[i]}')
    return len(actual)


def compare_vectors(binary, oracle):
    total = 0
    for op, rows, outputs in corpus():
        compare_stream(binary, oracle, [(op, inputs, outputs) for inputs in rows])
        total += len(rows)
        print(f'PASS ${op:02X} {len(rows)} vectors, zero Snes9x byte errors', flush=True)
    print(f'PASS {total} G37 arithmetic vectors')
