"""Summarize exclusive renderer samples, path counts and unprofiled comparisons."""
from collections import Counter
import json
from pathlib import Path
from statistics import mean
import sys

from profile_report import aggregate, category

STAGES = {
    'Tiles': ('mode1_background', 'scan_tiles', 'ppu_handleOPT', 'ppu_getOffsetValue'),
    'Affine': ('scan_affine', 'ppu_getPixelForMode7', 'ppu_calculateMode7Starts'),
    'SIMD': ('simd_output',),
    'Scalar': ('scan_scalar',),
    'Sprites': ('ppu_evaluateSprites', 'sprite_lists', 'visible_sprites'),
    'Overlay': ('scan_objects',),
    'Setup': ('scan_render', 'active_layers', 'window_spans', 'ppu_runLine'),
}


def breakdown(runs):
    _, leaves = aggregate(runs)
    bins = {stage: sum(leaves[k] for k in names) for stage, names in STAGES.items()}
    video = sum(v for k, v in leaves.items() if category(k) == 'Video')
    return video, bins


def rows(data):
    cases = {w['id']: w['runs'] for w in data['workloads']}
    all_runs = [run for runs in cases.values() for run in runs]
    cases['Total'] = all_runs
    for interval in sorted({r['interval'] for r in all_runs}):
        cases[f'{interval} us'] = [r for r in all_runs if r['interval'] == interval]
    return cases


def profile(root, label):
    def read(name):
        return json.loads((root / name / f'{label}-simd-rewind.json').read_text())
    original = read('g18' if (root / 'g18').is_dir() else 'release')
    diagnostic = read('split')
    a, b = rows(original), rows(diagnostic)
    if a.keys() != b.keys() or original['chrome'] != diagnostic['chrome']:
        raise ValueError('Mismatched sampling workloads or browser versions')
    for groups in (a, b):
        print(sum(sum(r['hits'].values()) for r in groups['Total']), 'samples over',
              sum(r['frames'] for r in groups['Total']), 'frames')
    print(f"{'Case':<16}", *(f'{x:>7}' for x in ('Release', 'Split', *STAGES, 'Rest')))
    for key in a:
        assert [(r['frames'], r['interval']) for r in a[key]] == [
            (r['frames'], r['interval']) for r in b[key]]
        video, bins = breakdown(b[key])
        values = [breakdown(a[key])[0], video, *bins.values(), video - sum(bins.values())]
        print(f'{key:<16}', *(f'{x:7.2f}' for x in values))
    if original.get('version') == 'g18':
        return
    counts = json.loads((root / f'{label}-counts.json').read_text())
    assert counts['release'] == original['release']
    total = Counter()
    for key, r in counts['results'].items():
        assert r['frames'] == a[key][0]['frames']
        total.update(r)
    for k in ('mode1', 'math', 'window', 'simple', 'wide', 'direct'):
        print(k, f"{100 * total[k] / total['active']:.2f}%", end='  ')
    if total['chunks']:
        print('empty groups', f"{100 * total['empty'] / total['chunks']:.2f}%", end='')
    print()


def trials(path):
    report = json.loads(path.read_text())
    print(path.name, report['version'], report['baseline'])
    for k, v in report['weighted'].items():
        print(f"{k:<10} {v['mean']:.5f} ms  p95 {v['p95']:.4f}  "
              f"{100 * (v['speedup'] - 1):+5.2f}%  {v['wins']}/{v['blocks']}")
    for w in report['workloads']:
        print(w['id'], *(f"{v['mean']:.4f}" for v in w['summary'].values()))


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv) > 1 else 'build/render')
    for label in ('full', 'mixed'):
        have_pair = all((root / variant / f'{label}-simd-rewind.json').exists()
                        for variant in ('g18', 'split'))
        if (root / f'{label}-counts.json').exists() or have_pair:
            profile(root, label)
        for path in sorted(root.glob(f'*-{label}.json')):
            trials(path)
    if (root / 'features.json').exists():
        runs = json.loads((root / 'features.json').read_text())['runs']
        for k in runs[0]:
            print(k, f"{mean(t for r in runs for t in r[k]['times']):.5f} ms")
