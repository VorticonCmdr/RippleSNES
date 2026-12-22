"""Build G18 CPU read diagnostics and trials only in throwaway source trees."""
from functools import partial
import shutil
import sys

from build import ROOT, build
from lab import bus
from lab.render import edit

OUT = ROOT / 'build/reads'
TRIALS = ('page', 'guard', 'clock')
VARIANTS = ('release', 'split', 'counts', *TRIALS, 'combined', 'page-guard', 'mapped')


def prepare(variant, core):
    snes = core / 'snes.c'
    signature = 'uint8_t snes_cpuRead(void* mem, uint32_t adr) {'
    text = snes.read_text()
    start = text.index(signature)
    end = text.index('\n}', start) + 2
    body = text[start:end]
    if variant == 'counts':
        # cpu_readOpcode includes operand bytes. Count instruction starts separately.
        opcode = 'static uint8_t cpu_readOpcode(Cpu* cpu) {'
        edit(core / 'cpu.c', opcode, opcode + '\n  extern void read_fetch(void); read_fetch();')
        for path in (core / 'cpu.c', core / 'cpu_group.h'):
            if not path.exists():
                shutil.copyfile(ROOT / 'core/cpu_group.h', path)
            key = 'uint8_t opcode = cpu_readOpcode(cpu);'
            edit(path, key, key + '\n    extern void read_opcode(void); read_opcode();')
        edit(snes, signature, '#include "read_counts.h"\n' + signature)
        shutil.copy(ROOT / 'lab/read_counts.h', core)
        edit(snes, body, body.replace('  snes_checkDma', '  count_before(snes, adr, cycles);\n  snes_checkDma')
             .replace('  snes_cpuCycles', '  count_after(snes, cycles);\n  snes_cpuCycles'))
    else:
        switches = TRIALS if variant == 'combined' else variant.split('-')
        defines = ''.join(f'#define READ_{k.upper()}\n' for k in switches)
        shutil.copy(ROOT / 'lab/read_trials.h', core)
        edit(snes, body, defines + '#include "read_trials.h"\n' + signature +
             '\n  Snes* snes = mem;\n  return trial_read(snes, adr);\n}')


def compile_player(variant):
    if variant not in VARIANTS:
        raise ValueError(variant)
    dest = OUT / variant
    build(dest, variant='direct', tools=True, compat=True, shortcuts=True, bulk=True,
          blank=True, sprite_groups=True, palette=True, reuse_priorities=True,
          video='compact', options=bus.ALL, ppu=bus.COMPOSITION['compose'],
          scanlines='hybrid', simd='full', timing=bus.FAST, interpreter='batch',
          symbols=dest / 'named.wasm' if variant in ('release', 'split') else None,
          prepare_sources=None if variant == 'release' else partial(prepare, variant))


if __name__ == '__main__':
    for name in sys.argv[1:] or VARIANTS:
        compile_player(name)
