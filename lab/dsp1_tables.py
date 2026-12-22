"""Generate just the two small mathematical grids used by G37. See docs/g37.md."""
from math import isqrt, pi, sin


def generate(core):
    # A quarter turn in 64 equal steps. Clamp the positive endpoint to Q15.
    quarter = [min(32767, int(32768 * sin(pi * i / 128))) for i in range(65)]
    # For 1/4 <= x <= 1, interpolate 32767 * sqrt(x) in steps of 1/64.
    roots = [isqrt(32767**2 * i // 64) for i in range(16, 65)]
    # The penultimate knot is one unit higher in independent $28 results.
    roots[-2] += 1
    with (core / 'dsp1_tables.h').open('w') as header:
        for name, grid in [('quarter', quarter), ('roots', roots)]:
            header.write('static const int16_t ' + name + '[] = {')
            header.write(', '.join(map(str, grid)))
            header.write('};\n')
