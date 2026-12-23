"""Generate ST010 numeric grids at build time. See docs/g101.md."""
from math import atan2, pi, sin


def generate(core):
    phases = [round(32767 * sin(i * pi / 128)) for i in range(256)]
    angles = [round(atan2(x, y) * 128 / pi) for x in range(32) for y in range(32)]
    # One-unit deviations seen in the reference rotation output.
    for i in (120, 131, 147, 163):
        phases[i] -= 1
    for i in (206, 227, 231, 234, 238, 239, 241, 244, 246, 248, 252, 254):
        phases[i] += 1
    angles[10 * 32 + 9] = 32
    angles[31 * 32 + 8] = 53
    with (core / 'st010_tables.h').open('w') as f:
        for name, grid in [('int16_t phases', phases), ('uint8_t angles', angles)]:
            f.write('static const ' + name + '[] = {' + ','.join(map(str, grid)) + '};\n')
