"""Synthesize the HG51B constants from Fullsnes, verified against BizHawk."""
import hashlib
import math


def generate(core):
    values = [0xffffff] + [0x800000 // i for i in range(1, 256)]
    values.extend(math.isqrt(i << 40) for i in range(256))
    for fn in (lambda i: 2**24 * math.sin(i * math.pi / 256),
               lambda i: 2**24 * math.asin(i / 128) / math.pi,
               # tan(pi/4) is exactly one, independent of libm rounding.
               lambda i: 65536 if i == 64 else 65536 * math.tan(i * math.pi / 256),
               lambda i: 2**24 * math.cos(i * math.pi / 256)):
        values.extend(min(int(fn(i)), 0xffffff) for i in range(128))
    data = b''.join(x.to_bytes(3, 'little') for x in values)
    if hashlib.sha1(data).hexdigest() != 'a002f4efba42775a31185d443f3ed1790b0e949a':
        raise ValueError('CX4 generated data ROM differs from the reference digest')
    (core / 'cx4_table.h').write_text('static const unsigned cx4_table[1024] = {\n' +
                                     ',\n'.join(map(hex, values)) + '\n};\n')
