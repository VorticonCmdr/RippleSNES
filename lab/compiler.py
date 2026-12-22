"""G2 compiler experiment definitions. No tool discovery at import time."""
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import struct

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'build/g2'


@dataclass(frozen=True)
class Variant:
    opt: str = '-O3'
    lto: str = ''
    patches: tuple = ()
    train: bool = False
    optimize: bool = False


DIRECT = ('direct-cpu', 'direct-spc')
MATRIX = {
    'stock': Variant(),
    'os': Variant('-Os'),
    'oz': Variant('-Oz'),
    'lto': Variant(lto='full'),
    'thin': Variant(lto='thin'),
    'cpu': Variant(patches=DIRECT[:1]),
    'spc': Variant(patches=DIRECT[1:]),
    'direct': Variant(patches=DIRECT),
    'layout': Variant(patches=('hot-layout',)),
    'direct-lto': Variant(lto='full', patches=DIRECT),
    'pgo': Variant(train=True),
    'wasm-opt': Variant(optimize=True),
    'direct-pgo': Variant(patches=DIRECT, train=True),
}


def llvm_tool(compiler, name):
    override = os.getenv(name.upper().replace('-', '_'))
    if override:
        return override
    for suffix in ('-21', ''):
        path = Path(compiler).with_name(name + suffix)
        if path.is_file():
            return path
    raise SystemExit(f'Set {name.upper().replace("-", "_")} to the matching LLVM tool')


def wasm_opt():
    local = ROOT / 'build/binaryen/node_modules/.bin/wasm-opt'
    return os.getenv('WASM_OPT') or shutil.which('wasm-opt') or (local if local.exists() else None)


def train(tmp, compiler, sources):
    # Front-end counts can be shared across targets. Only the native training
    # executable links the instrumentation runtime. Wasm never imports it.
    raw = tmp / 'train.profraw'
    profile = tmp / 'train.profdata'
    trainer = tmp / 'trainer'
    subprocess.run([os.environ.get('CC', 'cc'), '-O3', '-fprofile-instr-generate',
                    ROOT / 'lab/train.c', ROOT / 'core/player.c', *sources, '-o', trainer],
                   check=True)
    corpus = subprocess.check_output(['node', ROOT / 'lab/train.js'])
    digests = []
    pos = 0
    while pos < len(corpus):
        length, = struct.unpack_from('<I', corpus, pos)
        pos += 4
        digests.append(hashlib.sha256(corpus[pos:pos + length]).hexdigest())
        pos += length
    print('Training on', *digests, flush=True)
    subprocess.run([trainer], env=dict(os.environ, LLVM_PROFILE_FILE=str(raw)),
                   input=corpus, check=True)
    tool = llvm_tool(compiler, 'llvm-profdata')
    subprocess.run([tool, 'merge', raw, '-o', profile], check=True)
    subprocess.run([tool, 'show', profile], check=True)
    return profile, digests


def flags(config, tmp, compiler, sources):
    args = [config.opt]
    digests = []
    if config.lto:
        args += ['-flto=' + config.lto, '-Wl,--lto-O3']
    if config.train:
        profile, digests = train(tmp, compiler, sources)
        args += ['-fprofile-instr-use=' + str(profile), '-Werror=profile-instr-out-of-date']
    return args, digests


def postprocess(path):
    binary = wasm_opt()
    if not binary:
        raise SystemExit('Install Binaryen or set WASM_OPT for this variant')
    subprocess.run([binary, '-O3', '--enable-bulk-memory', '--enable-sign-ext',
                    '--enable-nontrapping-float-to-int', path, '-o', path], check=True)


def inspect(compiler, path):
    tool = llvm_tool(compiler, 'llvm-objdump')
    listing = subprocess.check_output([tool, '-d', '--no-show-raw-insn', path], text=True)
    raw = path.read_bytes()
    probe = path.with_name('probe.wasm').read_bytes()
    return dict(sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw),
                probeSha256=hashlib.sha256(probe).hexdigest(),
                vectorOps=len(re.findall(r'\b(?:v128|i8x16|i16x8|i32x4|i64x2|f32x4|f64x2)\.', listing)),
                indirect=len(re.findall(r'\bcall_indirect\b', listing)))


def matrix(build):
    OUT.mkdir(parents=True, exist_ok=True)
    results = {}
    manifest = OUT / 'matrix.json'
    manifest.unlink(missing_ok=True)
    for name, config in MATRIX.items():
        if config.optimize and not wasm_opt():
            print('Skipping optional wasm-opt (Binaryen unavailable)')
            continue
        compiler, training = build(OUT / name, lab=True, variant=name, matrix=True)
        results[name] = inspect(compiler, OUT / name / 'player.wasm')
        results[name].update(vars(config), training=training)
        print(f"  {results[name]['indirect']} indirect call sites", flush=True)
    def version(cmd):
        return subprocess.check_output([cmd, '--version'], text=True).splitlines()[0]

    meta = dict(clang=version(compiler), native=version(os.environ.get('CC', 'cc')),
                binaryen=version(wasm_opt()) if wasm_opt() else None, variants=results)
    manifest.write_text(json.dumps(meta, indent=2) + '\n')
