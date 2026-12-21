#!/usr/bin/env node
/**
 * Verify that this bundle's PTC-mode rows are present and that the isolated
 * DSH runtime provides the two official registry classes the gate routes to.
 *
 * This is the CI runtime check behind the "Verify PTC mode" compat step.
 * It exits non-zero when the runtime argument is missing or any check fails;
 * it never treats a missing runtime as a pass.
 */
import { readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const args = process.argv.slice(2)
const argOf = (flag) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : undefined
}
const runtimeRoot = argOf('--runtime-root') ?? process.env.DSH_RUNTIME_ROOT ?? process.env.DSH_RUNTIME
const cell = argOf('--cell-id') ?? process.env.DSH_CELL_ID ?? 'local'

if (!runtimeRoot || !existsSync(runtimeRoot)) {
  console.error(`verify-ptc-mode: runtime root missing (${runtimeRoot ?? '<unset>'})`)
  process.exit(2)
}

const moduleRoot = runtimeRoot.endsWith('node_modules')
  ? runtimeRoot
  : join(runtimeRoot, 'node_modules')
const checks = {}
try {
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  checks.controllerRows = (patch.match(/^\s*- id: ptc-mode-controller\s*$/gm) ?? []).length
  checks.gateRows = (patch.match(/^\s*- id: ptc-mode-gate\s*$/gm) ?? []).length
  checks.controllerPresent = checks.controllerRows === 1
  checks.gatesPresent = checks.gateRows === 10
} catch (error) {
  console.error(`verify-ptc-mode: cannot read patch: ${error.message}`)
  process.exit(1)
}

for (const name of ['@deepseek-ai/dsh-tool-registry-ptc', '@deepseek-ai/dsh-tool-registry-native']) {
  const file = join(moduleRoot, name, 'lib', 'index.js')
  if (!existsSync(file)) {
    console.error(`verify-ptc-mode: runtime package missing: ${name} under ${moduleRoot}`)
    process.exit(1)
  }
  try {
    const mod = await import(pathToFileURL(file).href)
    const needs = name.endsWith('-ptc') ? ['PtcToolRegistry', 'apply'] : ['NativeToolRegistry', 'apply']
    checks[`${name}:exports`] = needs.every(k => mod[k] !== undefined)
    if (!checks[`${name}:exports`]) throw new Error(`missing export in ${name}`)
  } catch (error) {
    console.error(`verify-ptc-mode: import failed for ${name}: ${error.message}`)
    process.exit(1)
  }
}

const ok = checks.controllerPresent && checks.gatesPresent && checks['@deepseek-ai/dsh-tool-registry-ptc:exports'] && checks['@deepseek-ai/dsh-tool-registry-native:exports']
const result = { verdict: ok ? 'PASS' : 'FAIL', cell, runtimeRoot, checks }
console.log(JSON.stringify(result, null, 2))
if (!ok) process.exit(1)
