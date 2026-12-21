import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ptc-mode-contract.json', import.meta.url), 'utf8'))
const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const OCCURRENCE = (needle) => patch.split(needle).length - 1

test('contract fixture is complete and includes all host PTC composition differences', () => {
  assert.equal(fixture.controllerRowId, 'ptc-mode-controller')
  assert.equal(fixture.service, 'omoPtcMode')
  assert.equal(fixture.gateRowId, 'ptc-mode-gate')
  assert.equal(fixture.rootTool, 'run_code')
  assert.equal(fixture.noConfigForm, true)
  assert.deepEqual(fixture.gatePresets, [
    'omo-fork-chs', 'omo-explore', 'omo-librarian', 'omo-oracle', 'omo-momus',
    'omo-metis', 'omo-sisyphus-junior', 'omo-hephaestus', 'omo-sisyphus', 'omo-multimodal-looker',
  ])
  assert.equal(fixture.hostStandardPtcDiffRows.length, 4)
  assert.deepEqual(fixture.hostStandardPtcDiffRows.map((row) => row.id), ['workflow-ptc', 'tool-workflow', 'tool-cordis', 'tool-registry-ptc'])
})

test('one top-level ptc-mode-controller row exists without config or disabled', () => {
  assert.equal(OCCURRENCE('id: ptc-mode-controller'), 1)
  const block = patch.slice(patch.indexOf('id: ptc-mode-controller'), patch.indexOf('- insert:\n    - id: preset-omo-fork-chs'))
  assert.match(block, /name: '@tacrine_f\/oh-my-dsh-omo-fork-chs\/ptc-mode'/)
  assert.doesNotMatch(block, /config:|disabled:/)
})

test('gate is mounted exactly once in each of the ten presets at plugin indent', () => {
  const gateName = "@tacrine_f/oh-my-dsh-omo-fork-chs/ptc-mode-gate"
  assert.equal(OCCURRENCE(gateName), 10, 'expected exactly ten gate rows')
  const blocks = patch.split('\n- insert:\n').slice(1)
  for (const id of fixture.gatePresets) {
    const block = blocks.find((candidate) => candidate.includes(`id: preset-${id}`))
    assert.ok(block, `missing preset block ${id}`)
    assert.ok(block.includes(`- id: ptc-mode-gate\n            name: '${gateName}'`), `${id} missing gate row`)
  }
  const controllerBlock = blocks.find((candidate) => candidate.includes('id: ptc-mode-controller'))
  assert.ok(controllerBlock)
  assert.equal(controllerBlock.includes('ptc-mode-gate'), false)
})

test('no raw PTC/native registry plugin rows are mounted in the patch; the gate owns them', () => {
  assert.equal(patch.includes('@deepseek-ai/dsh-tool-registry-ptc'), false)
  assert.equal(patch.includes('@deepseek-ai/dsh-tool-registry-native'), false)
})

test('package exposes the two modules, ships them, and declares both registry peers', () => {
  assert.equal(manifest.exports['./ptc-mode'], './ptc-mode.mjs')
  assert.equal(manifest.exports['./ptc-mode-gate'], './ptc-mode-gate.mjs')
  assert.ok(manifest.files.includes('ptc-mode.mjs'))
  assert.ok(manifest.files.includes('ptc-mode-gate.mjs'))
  for (const name of ['@deepseek-ai/dsh-tool-registry-native', '@deepseek-ai/dsh-tool-registry-ptc']) {
    assert.equal(manifest.peerDependencies[name], '>=0.3.0-alpha.1 <0.4.0-0')
  }
})
