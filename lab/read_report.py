"""Report read counts, exclusive samples and whole-frame G18 trials separately."""
from collections import Counter
import json
from pathlib import Path
import sys

from profile_report import aggregate, caller_shares
from render_report import rows


def load(path):
    return json.loads(path.read_text())


def census(counts):
    cases = counts['results']
    total = sum(map(Counter, cases.values()), Counter())
    print(total['total'], 'reads over', total['frames'], 'frames')
    keys = ('opcodes', 'stream', 'romReads', 'ramReads', 'decoded', 'six', 'eight', 'twelve',
            'dma', 'refresh', 'event', 'quiet', 'mappedQuiet', 'mappedEight', 'joy')
    print(f"{'Reads (%)':<16} {'/frame':>8}", *(f'{k:>7}' for k in keys))
    for label, r in [*cases.items(), ('Total', total)]:
        print(f"{label:<16} {r['total']/r['frames']:8.1f}",
              *(f"{100*r[k]/r['total']:7.2f}" if r['total'] else '      -' for k in keys))


def contributions(runs, diagnostic):
    _, leaves = aggregate(runs)
    # The clock fallback is outside both read_clock and snes_cpuRead.
    # Include only samples for which Chrome resolved the direct caller.
    caller = 'read_clock' if diagnostic else 'snes_cpuRead'
    share = dict(caller_shares(runs, 'snes_runCycles')).get(caller, 0)
    return [leaves['snes_cpuRead'], leaves['snes_runCycles'] * share / 100]


def samples(control, split, counts):
    a, b = rows(control), rows(split)
    assert control['reads'] == 'release' and split['reads'] == 'split'
    assert counts['release'] == control['release'] != split['release']
    assert control['chrome'] == split['chrome'] and control['cpu'] == split['cpu']
    assert list(a) == list(b)
    assert list(counts['results']) == [w['id'] for w in control['workloads']]
    for group in (a, b):
        print(sum(sum(r['hits'].values()) for r in group['Total']), 'samples over',
              sum(r['frames'] for r in group['Total']), 'frames')
    keys = ['read_time', 'read_dma', 'read_clock', 'read_data']
    print(f"{'Whole run (%)':<16}   G18    slow  |  wrapper    slow    time     DMA   clock    data")
    for label in a:
        assert [(r['frames'], r['interval']) for r in a[label]] == [
            (r['frames'], r['interval']) for r in b[label]]
        if label in counts['results']:
            assert all(r['frames'] == counts['results'][label]['frames'] for r in a[label])
        _, leaves = aggregate(b[label])
        values = contributions(b[label], True) + [leaves[k] for k in keys]
        print(f'{label:<16}', *(f'{v:6.2f}' for v in contributions(a[label], False)), ' |',
              *(f'{v:7.2f}' for v in values))
    _, leaves = aggregate(b['Total'])
    total = sum(leaves[k] for k in keys)
    if total:
        print('Four helpers only', *(f'{k} {100*leaves[k]/total:.2f}%' for k in keys))
    for leaf in ('snes_cpuRead', 'snes_runCycles'):
        print('Immediate callers of', leaf, *(f'{k} {v:.2f}%' for k, v in
                                              caller_shares(a['Total'], leaf)[:6]))


def benchmark(bench, counts, split):
    assert bench['baseline'] == 'G18 SIMD with rewind' and bench['finalStateCompared']
    assert bench['modules']['stock']['sha256'] == counts['release']
    if 'split' in bench['modules']:
        assert bench['modules']['split']['sha256'] == split['release']
    if bench['engine'] == 'chrome':
        assert bench['version'] == split['chrome'] and bench['cpu'] == split['cpu']
    inputs = {w['id']: w['frames'] - bench['warmup'] for w in bench['workloads']}
    assert inputs == {k: v['frames'] for k, v in counts['results'].items()}
    print(bench['engine'], bench['version'], 'frame ms, p95, throughput gain, faster blocks, passes')
    passes = []
    for i in range(bench['repeats']):
        sums = Counter()
        for w in bench['workloads']:
            for run in w['runs'][i]:
                sums[run['name']] += sum(run['times'])
        passes.append(sums)
    for name, row in bench['weighted'].items():
        gains = [100 * (sums['stock'] / sums[name] - 1) for sums in passes]
        print(f"{name:<10} {row['mean']:.5f} {row['p95']:.4f} {100*(row['speedup']-1):+6.2f}% "
              f"{row['wins']:3}/{row['blocks']}", *(f'{v:+.2f}%' for v in gains))
    print(f"{'Throughput (%)':<16}", *(f'{k:>9}' for k in bench['weighted']))
    for w in bench['workloads']:
        print(f"{w['id']:<16}", *(f"{100*(v['speedup']-1):+9.2f}" for v in w['summary'].values()))


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv) > 1 else 'build/reads')
    if not any(root.glob('*-counts.json')):
        raise SystemExit('Run lab/read_counts.js on the local timing file first')
    for label in ('full', 'mixed'):
        file = root / f'{label}-counts.json'
        if not file.exists():
            continue
        counts = load(file)
        census(counts)
        name = f'{label}-simd-rewind.json'
        split = load(root / 'split' / name)
        samples(load(root / 'release' / name), split, counts)
        controls = {}
        for timing in sorted([*root.glob(f'*-{label}.json'), *root.glob(f'*-{label}-mapped.json')]):
            trial = load(timing)
            for k, module in trial['modules'].items():
                if controls.setdefault(k, module) != module:
                    raise ValueError(f'Inconsistent {k} module in {timing}')
            print(timing.name)
            benchmark(trial, counts, split)
