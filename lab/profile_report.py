"""Summarize exclusive Chrome samples. A caller never gets a second charge."""
import json
from collections import Counter
from pathlib import Path
import sys

GROUPS = ('Video', 'Clock', 'Bus', 'CPU', 'SPC/APU', 'DSP', 'DMA', 'History', 'Other')


def category(name):
    if (name.startswith(('sh_', 'save_state', 'snes_saveState', 'snes_writeState',
                         'js:snapshot', 'js:changed'))
            or name.endswith('_handleState')):
        return 'History'
    if name.startswith(('ppu_', 'snes_setPixels', 'scan_', 'mode1_', 'simd_output',
                        'active_layers', 'window_spans', 'sprite_lists', 'visible_sprites')):
        return 'Video'
    if name.startswith(('snes_runCycles', 'snes_runCycle', 'clock_')):
        return 'Clock'
    if name.startswith(('snes_cpu', 'snes_read', 'snes_rread', 'snes_write', 'cart_', 'input_')):
        return 'Bus'
    if name.startswith(('cpu_', 'snes_runFrame')):
        return 'CPU'
    if name.startswith(('spc_', 'apu_', 'snes_catchupApu')):
        return 'SPC/APU'
    if name.startswith(('dsp_', 'snes_setSamples')):
        return 'DSP'
    if name.startswith(('dma_', 'snes_dma', 'snes_syncCycles')):
        return 'DMA'
    return 'Other'


def aggregate(runs):
    # Different sampling intervals must not give the higher rate more weight.
    # Normalize leaves inside each capture, then weight by time in its replay loop.
    ms = sum(r['ms'] for r in runs)
    leaves, groups = Counter(), Counter()
    for r in runs:
        scale = 100 * r['ms'] / (ms * sum(r['hits'].values()))
        for name, count in r['hits'].items():
            leaves[name] += count * scale
            groups[category(name)] += count * scale
    return groups, leaves


def caller_shares(runs, leaf):
    # Normalize with the same weights as aggregate, then take shares within
    # one helper. These are sample proportions, not dynamic call counts.
    callers = Counter()
    for r in runs:
        scale = r['ms'] / sum(r['hits'].values())
        counts = r['callers'].get(leaf, {})
        if sum(counts.values()) != r['hits'].get(leaf, 0):
            raise ValueError(f'Incomplete caller counts for {leaf}')
        for name, count in counts.items():
            callers[name] += count * scale
    total = sum(callers.values())
    return [(name, 100 * cost / total) for name, cost in callers.most_common()]


def report(path):
    data = json.loads(path.read_text())
    rows = {w['id']: w['runs'] for w in data['workloads']}
    runs = [r for case in rows.values() for r in case]
    samples = sum(sum(r['hits'].values()) for r in runs)
    frames = sum(r['frames'] for r in runs)
    print(data['label'], samples, 'samples over', frames, 'frames')
    print(f"{'Case':<19}", *(f'{label:>8}' for label in GROUPS))
    for label, series in [*rows.items(), ('Total', runs),
                          *((f'{i} us', [r for r in runs if r['interval'] == i])
                            for i in sorted({r['interval'] for r in runs}))]:
        groups, _ = aggregate(series)
        print(f'{label:<19}', *(f'{groups[k]:8.1f}' for k in GROUPS))
    _, leaves = aggregate(runs)
    print('Top leaves (%)', ', '.join(f'{k} {v:.1f}' for k, v in leaves.most_common(14)))

    for leaf in sorted({k for r in runs for k in r.get('callers', {})}):
        top = caller_shares(runs, leaf)[:6]
        print(f'Callers of {leaf} (%)', ', '.join(f'{k} {v:.1f}' for k, v in top))


if __name__ == '__main__':
    for name in sys.argv[1:]:
        report(Path(name))
