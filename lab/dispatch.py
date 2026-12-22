"""Generate dispatch experiments from the pinned interpreter in a temporary tree."""
from pathlib import Path
import hashlib
import re

PIN = 'dc1aac884ab84e16d50e4e4d863ab6f292ef8cbcfba25a905a05cf426d951c5d'
VARIANTS = ('table', 'modes', 'handlers', 'decoded', 'batch', 'block', 'unity', 'unity-batch', 'loop')
SWITCH = 'static void cpu_doOpcode(Cpu* cpu, uint8_t opcode)'
SPECIALIZED = ('modes', 'handlers', 'decoded', 'block')
GROUPED = ('batch', 'block', 'unity-batch', 'loop')
MODE = """
static unsigned cpu_mode(Cpu* cpu) {
  return cpu->e ? 4 : (cpu->mf << 1) | cpu->xf;
}
"""


def specialize(code, mode):
    # Clone only stack, addressing and ALU helpers. Leave cpu_setFlags
    # dynamic, including the flag update after XCE changes E.
    stack = code[code.index('static uint8_t cpu_pullByte(Cpu* cpu) {'):
                 code.index('static uint16_t cpu_readWord(Cpu* cpu, uint32_t adrl, uint32_t adrh, bool intCheck) {')]
    alu = code[code.index('static uint32_t cpu_adrImm('):code.index(SWITCH + ' {')]
    helpers = stack + alu
    names = re.findall(r'^static \w+ (cpu_\w+)\(', helpers, re.M)
    rename = re.compile(r'\b(' + '|'.join(names) + r')\b')
    body = helpers + code[code.index(SWITCH + ' {'):]
    body = rename.sub(r'\1_' + str(mode), body)
    for flag, value in [('mf', mode == 4 or mode & 2), ('xf', mode == 4 or mode & 1)]:
        body = body.replace('cpu->' + flag, 'true' if value else 'false')
    return body.replace('if(cpu->e)', 'if(true)' if mode == 4 else 'if(false)')


def table(code, count):
    parts, rows = [], []
    for mode in range(count):
        source = specialize(code, mode) if count > 1 else code[code.index(SWITCH + ' {'):]
        helpers, switch = source.split(SWITCH + ' {')
        parts.append(helpers)
        cases = re.findall(r'^    case 0x([\da-f]{2}): \{(.*?)^      break;\n    }', switch, re.M | re.S)
        if [int(key, 16) for key, _ in cases] != list(range(256)):
            raise ValueError('Expected 256 ordered LakeSnes handlers')
        names = []
        for key, body in cases:
            name = f'op_{mode}_{key}'
            parts.append('static void ' + name + '(Cpu* cpu) {' + body + '}\n')
            names.append(name)
        rows.append('{' + ', '.join(names) + '}')
    parts.append('static void (*const handlers[][256])(Cpu*) = {\n' + ',\n'.join(rows) + '};\n')
    return ''.join(parts)


def generate(code, variant):
    if variant not in SPECIALIZED and variant != 'table':
        return code
    result = code[:code.index(SWITCH + ' {')]
    if variant in SPECIALIZED:
        result += MODE
    if variant == 'modes':
        for mode in range(5):
            result += specialize(code, mode).replace('cpu_doOpcode(', f'dispatch_{mode}(')
        result += SWITCH + ' {\n  switch(cpu_mode(cpu)) {\n'
        for mode in range(5):
            result += f'    case {mode}: dispatch_{mode}(cpu, opcode); break;\n'
        return result + '  }\n}\n'
    result += table(code, 1 if variant == 'table' else 5)
    if variant in ('decoded', 'block'):
        result += '#include "decoded.h"\n'
    if variant == 'decoded':
        call = 'cpu_cached(cpu, &cpu->decoded[(uint16_t)(cpu->pc - 1) & 1023], opcode);'
    else:
        mode = '0' if variant == 'table' else 'cpu_mode(cpu)'
        call = f'handlers[{mode}][opcode](cpu);'
    return result + SWITCH + ' {\n  ' + call + '\n}\n'


def apply(core: Path, variant):
    if variant not in VARIANTS:
        raise ValueError(variant)
    original = Path(__file__).resolve().parents[1] / 'vendor/lakesnes/snes/cpu.c'
    if hashlib.sha256(original.read_bytes()).hexdigest() != PIN:
        raise ValueError('Review CPU generation rules for the new LakeSnes revision')
    cpu, header, snes = (core / file for file in ('cpu.c', 'cpu.h', 'snes.c'))
    code = generate(cpu.read_text(), variant)
    fields = header.read_text()
    if variant in ('decoded', 'block'):
        fields = fields.replace('struct Cpu {', '''typedef struct Decoded {
  uint32_t address;
  uint8_t mode, opcode;
  void (*execute)(Cpu*);
} Decoded;

struct Cpu {''').replace('  bool resetWanted;', '  bool resetWanted;\n  Decoded decoded[1024];')
        reset = 'void cpu_reset(Cpu* cpu, bool hard) {'
        code = code.replace(reset, reset + '\n  memset(cpu->decoded, 0, sizeof cpu->decoded);')
    if variant in GROUPED:
        fields = fields.replace('void cpu_runOpcode', 'void cpu_runGroup(Cpu* cpu);\nvoid cpu_runOpcode')
        text = snes.read_text()
        start = text.index('static inline void snes_frameStep')
        end = text.index('void snes_runFrame', start)
        frame = text[start:end]
        if frame.count('cpu_runOpcode(cpu);') != 1:
            raise ValueError('Expected G8 frame dispatch')
        snes.write_text(text[:start] + frame.replace('cpu_runOpcode(cpu);', 'cpu_runGroup(cpu);') + text[end:])
        if variant == 'block':
            code += '#define CPU_BLOCK\n'
        group = 'cpu_loop' if variant == 'loop' else 'cpu_group'
        code += f'#include "{group}.h"\n'
    header.write_text(fields)
    cpu.write_text(code)
    if variant in ('unity', 'unity-batch'):
        cpu.rename(core / 'cpu.inc')
        snes.write_text(snes.read_text() + '\n#include "cpu.inc"\n')
