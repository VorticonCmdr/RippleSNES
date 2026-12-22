"""Optional independent SingleStepTests. Supply a local 65816/v1 directory."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
FIELDS = 'pc s p a x y dbr d pbr e'.split()


def runner(work, compat):
    src = work / 'snes'
    shutil.copytree(ROOT / 'vendor/lakesnes/snes', src)
    if compat:
        subprocess.run(['patch', '-s', '-p1', '-i', ROOT / 'patches/g12-cpu.patch'],
                       cwd=work, check=True)
    lib = work / 'check.so'
    subprocess.run([os.environ.get('CC', 'cc'), '-O2', '-shared', '-fPIC', '-I', src,
                    ROOT / 'checks/vectors.c', src / 'statehandler.c', '-o', lib], check=True)
    return ctypes.CDLL(str(lib)).compare


def pack(case):
    values = [case[phase][key] for phase in ('initial', 'final') for key in FIELDS]
    values.append(len(case['cycles']))
    for address, byte, signals in case['cycles']:
        values.extend([address or 0, 0 if byte is None else 2 if signals[3] == 'w' else 1, byte or 0])
    return (ctypes.c_uint32 * len(values))(*values)


def run(directory):
    report = {}
    with TemporaryDirectory() as tmp:
        before = runner(Path(tmp) / 'before', False)
        after = runner(Path(tmp) / 'after', True)
        for opcode in '00 02 40 9a 1b 80 b5 b6 b2 a1 b1'.split():
            raw = (directory / (opcode + '.e.json')).read_bytes()
            cases = json.loads(raw)
            assert len(cases) == 10000
            old = new = 0
            for case in cases:
                data = pack(case)
                old += bool(before(data))
                result = after(data)
                if result and new < 2:
                    print(case['name'], (FIELDS + ['bus'])[result - 1], case['cycles'])
                new += bool(result)
            print(opcode, 'mismatches', old, '->', new, flush=True)
            report[opcode] = dict(sha256=hashlib.sha256(raw).hexdigest(),
                                  cases=len(cases), before=old, after=new)
    dest = ROOT / 'build/g12'
    dest.mkdir(parents=True, exist_ok=True)
    (dest / 'vectors.json').write_text(json.dumps(report, indent=2) + '\n')
    return any(row['after'] for row in report.values())


if __name__ == '__main__':
    sys.exit(run(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'build/g12/vectors'))
