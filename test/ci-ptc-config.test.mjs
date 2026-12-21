import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const ci = readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8')

test('CI has a Verify PTC mode compat step wired to tools/verify-ptc-mode.mjs', () => {
  assert.match(ci, /name: Verify PTC mode/)
  assert.match(ci, /node tools\/verify-ptc-mode\.mjs --runtime-root "\$DSH_RUNTIME_ROOT" --cell-id "\$DSH_CELL_ID"/)
  assert.ok(existsSync(path.join(root, 'tools', 'verify-ptc-mode.mjs')))
})

test('the PTC verifier refuses a missing runtime argument', () => {
  const source = readFileSync(path.join(root, 'tools', 'verify-ptc-mode.mjs'), 'utf8')
  assert.match(source, /runtime root missing/)
  assert.match(source, /process\.exit\(2\)/)
  assert.match(source, /checks\.gatesPresent/)
})
