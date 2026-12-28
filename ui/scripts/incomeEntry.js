import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

// Resolve one entry for this build. A stale file from a previous successful
// build must never enable Wasm after a failed or explicitly TS-only build.
export function incomeEntry(root, command, mode, engine = process.env.MOWER_RIIC_ENGINE || 'auto') {
  const ts = resolve(root, 'ui/src/riic/incomeTsOnly.js')
  if (!['auto', 'ts', 'wasm'].includes(engine))
    throw Error('MOWER_RIIC_ENGINE must be auto, ts or wasm')
  if (command !== 'build' || mode !== 'production' || engine === 'ts') return ts
  const cwd = resolve(root, 'native/riic')
  const target = resolve(cwd, 'target')
  const platform = 'wasm32-unknown-unknown'
  const staged = resolve(target, 'vite-web')
  try {
    if (!existsSync(resolve(cwd, 'Cargo.toml'))) throw Error('missing native/riic')
    const build = spawnSync(
      'cargo',
      ['build', '--offline', '--locked', '--release', '--lib', '--target', platform, '--target-dir', target, '-j', '3'],
      { cwd, windowsHide: true, stdio: 'inherit' }
    )
    if (build.error) throw build.error
    if (build.status !== 0) throw Error('cargo build failed')
    mkdirSync(staged, { recursive: true })
    for (const name of readdirSync(resolve(cwd, 'web'))) {
      if (name.endsWith('.mjs')) copyFileSync(resolve(cwd, 'web', name), resolve(staged, name))
    }
    const file = 'mower_riic.wasm'
    copyFileSync(resolve(target, platform, 'release', file), resolve(staged, file))
    console.info('[income] Rust/Wasm + TypeScript')
    return resolve(staged, 'income.mjs')
  } catch (error) {
    if (engine === 'wasm') throw error
    console.warn('[income] TypeScript only:', error.message)
    return ts
  }
}
