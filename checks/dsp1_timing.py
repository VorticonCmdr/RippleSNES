"""Independent, tick-stepped bus schedule for the native DSP-1 probe."""
from fractions import Fraction
import os
import random
import subprocess

from compatibility import ROOT

REV = 'e466fef5b122825090097eb78370638d554fd492'


def vectors(math=False, transforms=False, projection=False):
    rng = random.Random(36)
    edges = [0, 1, -1, 128, -128, -32768, 32767, 16384]
    for op in [0x00, 0x20, 0x08]:
        for i in range(128):
            a, b, c = ([edges[i // 8], edges[i % 8], edges[i % 7]] if i < 64 else
                       [rng.randrange(-32768, 32768) for _ in range(3)])
            if op == 8:
                value = 2 * (a * a + b * b + c * c)
                yield op, [a, b, c], [value, value >> 16], [6, 14, 4, 4, 2, 4]
            else:
                value = (a * b) // 32768 + (op == 0x20)
                yield op, [a, b], [value], [6, 12, 4, 4]

    if math:
        from dsp1_math import cases
        yield from cases()
    if transforms:
        from dsp1_transforms import cases
        yield from cases()
    if projection:
        from dsp1_projection import cases
        yield from cases()


def timeline(math=False, transforms=False, projection=False):
    # Book II, command delays. Step a separate oscillator on
    # every two-master-clock tick. Never consult the core's deadlines.
    for pal, master in enumerate([Fraction(236250000, 11), Fraction(21281370)]):
        step = Fraction(2 * 7600000, master)
        for index, (op, inputs, outputs, delays) in enumerate(vectors(math, transforms, projection)):
            yield 0, 'R', pal
            at = 2 * (index % 32 + 1)
            yield at, 'S', 0x84
            yield at, 'W', op
            for i, count in enumerate(delays):
                phase = (at // 2) * step % 1
                while phase < count:
                    yield at, 'S', 4 if not i else 0
                    # The longest commands span the console's DRAM
                    # refresh. The oscillator keeps running while the host stalls.
                    ticks = 21 if at % 1364 == 534 else 1
                    phase += ticks * step
                    at += 2 * ticks
                if i == len(delays) - 1:
                    yield at, 'S', 0x84
                    break
                yield at, 'S', 0x80
                action, value = (('W', inputs[i]) if i < len(inputs) else
                                 ('D', outputs[i - len(inputs)]))
                if value is None:
                    action, value = 'W', 0x8000
                yield at, action, value & 255
                yield at, 'S', 0x90
                at += 48 if 528 <= at % 1364 < 536 else 8
                yield at, 'S', 0x90
                yield at, action, (value >> 8) & 255


def compare(binary, work, reference, math=False, transforms=False, projection=False):
    trace = list(timeline(math, transforms, projection))
    request = ''.join(f'{at} {op} {arg if op in "WR" else 0}\n' for at, op, arg in trace)
    expected = [f'{at} {op} {arg}' for at, op, arg in trace if op in 'SD']

    def run(*cmd):
        actual = subprocess.check_output(cmd, input=request, text=True, timeout=30).splitlines()
        assert len(actual) == len(expected)
        return actual

    for i, (line, result) in enumerate(zip(expected, run(binary, '--trace'))):
        assert line == result, f'Observation {i}: expected {line}, got {result}'
    transactions = sum(op == "R" for _, op, _ in trace)
    print(f'PASS {len(expected)} timed observations across {transactions} NTSC/PAL transactions', flush=True)
    if not reference:
        return
    root = reference.resolve()
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    if revision != REV:
        raise SystemExit(f'Expected Snes9x {REV}')
    oracle = work / 'snes9x'
    subprocess.run([os.environ.get('CXX', 'c++'), '-std=c++17', '-O2', '-I', root,
                    ROOT / 'checks/dsp1-reference.cpp', root / 'dsp1.cpp', '-o', oracle], check=True)
    matches = busy = 0
    for i, (line, result) in enumerate(zip(expected, run(oracle))):
        at, op, arg = line.split()
        if op == 'D':
            assert line == result, f'Snes9x observation {i}: expected {line}, got {result}'
            matches += 1
        else:
            assert result == f'{at} S 128'
            busy += int(arg) < 128
    print(f'PASS Snes9x matched {matches} result bytes. It reported ready at {busy} busy samples.')
    if projection:
        from dsp1_projection import compare_projection
        compare_projection(binary, oracle)
    if transforms:
        from dsp1_transforms import compare_transforms
        compare_transforms(binary, oracle)
    if math:
        from dsp1_math import compare_vectors
        compare_vectors(binary, oracle)
