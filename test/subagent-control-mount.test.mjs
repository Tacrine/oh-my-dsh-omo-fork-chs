// Configuration-semantics assertions for the subagent messaging row.
//
// This test reads the repository's own `cordis.patch.yml` and asserts what the patch
// declares. It deliberately does not import or exercise any upstream DSH package: the
// change under test is configuration, so the contract worth pinning here is the shape
// and placement of the rows, not upstream tool behaviour.

import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const PATCH_TEXT = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

const ROW_PATTERN = /^\s*- id: tool-subagent-control$/
const PRESET_IDS = [
  'omo-explore',
  'omo-librarian',
  'omo-oracle',
  'omo-momus',
  'omo-metis',
  'omo-sisyphus-junior',
  'omo-hephaestus',
  'omo-multimodal-looker',
]
const FORBIDDEN_WHOLE_VALUES = [
  "'@deepseek-ai/dsh-tool-subagent'",
  "'@deepseek-ai/dsh-workflow-ptc'",
  "'@deepseek-ai/dsh-tool-workflow'",
  "'@deepseek-ai/dsh-tool-ralph'",
  "'@deepseek-ai/dsh-tool-ask-user'",
  "'@deepseek-ai/dsh-plan-mode'",
]

function segments() {
  return PATCH_TEXT.split('\n- insert:')
}

function presetOf(segment) {
  const match = segment.match(/^\s+id: (omo-[a-z-]+)$/m)
  return match ? match[1] : null
}

function presetSegment(preset) {
  for (const segment of segments()) {
    if (presetOf(segment) === preset) return segment
  }
  return null
}

function indentOf(line) {
  return /^\s*/.exec(line)[0].length
}

function rowIndexOf(segment) {
  const lines = segment.split('\n')
  const index = lines.findIndex((line) => ROW_PATTERN.test(line))
  return { lines, index }
}

test('exactly ten tool-subagent-control rows are mounted', () => {
  const occurrences = PATCH_TEXT.split('- id: tool-subagent-control').length - 1
  assert.equal(occurrences, 10, 'expected exactly ten messaging rows across the patch')
})

test('each of the eight subagent presets mounts one row with the exact four-line shape', () => {
  const identified = segments()
    .map(presetOf)
    .filter((id) => id !== null)
  assert.equal(identified.length, 10, 'expected exactly ten preset declarations to be identified')

  for (const preset of PRESET_IDS) {
    const segment = presetSegment(preset)
    assert.ok(segment, `preset ${preset} was not identified in the patch`)
    const { lines, index } = rowIndexOf(segment)
    assert.ok(index >= 0, `preset ${preset} mounts no tool-subagent-control row`)

    assert.equal(indentOf(lines[index]), 10, `preset ${preset}: id indent`)
    assert.equal(lines[index].trim(), '- id: tool-subagent-control', `preset ${preset}: id value`)
    assert.equal(indentOf(lines[index + 1]), 12, `preset ${preset}: name indent`)
    assert.equal(lines[index + 1].trim(), "name: '@deepseek-ai/dsh-tool-subagent-control'", `preset ${preset}: name value`)
    assert.equal(indentOf(lines[index + 2]), 12, `preset ${preset}: config indent`)
    assert.equal(lines[index + 2].trim(), 'config:', `preset ${preset}: config key`)
    assert.equal(indentOf(lines[index + 3]), 14, `preset ${preset}: interrupt indent`)
    assert.equal(lines[index + 3].trim(), 'interrupt: false', `preset ${preset}: interrupt value`)
  }
})

test('each row sits at the preset level with the expected neighbours', () => {
  for (const preset of PRESET_IDS) {
    const segment = presetSegment(preset)
    assert.ok(segment, `preset ${preset} was not identified in the patch`)
    const { lines, index } = rowIndexOf(segment)
    assert.ok(index >= 0, `preset ${preset} mounts no tool-subagent-control row`)

    const indent = indentOf(lines[index])
    const anchorId = preset === 'omo-multimodal-looker' ? 'tool-fs' : 'tool-web'
    const anchorLine = lines.find((line) => new RegExp(`^\\s*- id: ${anchorId}$`).test(line))
    assert.ok(anchorLine, `preset ${preset} has no - id: ${anchorId} row to compare against`)
    assert.equal(indent, indentOf(anchorLine), `preset ${preset}: indent must match the ${anchorId} row`)

    let previous = index - 1
    while (previous >= 0 && lines[previous].trim() === '') previous -= 1
    assert.ok(previous >= 0 && indentOf(lines[previous]) >= 14, `preset ${preset}: preceding row is not nested below the row`)

    let next = index + 4
    while (next < lines.length && lines[next].trim() === '') next += 1
    // The next non-empty line is the segment boundary, i.e. the following top-level
    // `- insert:` row, which carries no indentation.
    assert.equal(next < lines.length ? indentOf(lines[next]) : 0, 0, `preset ${preset}: following row is not at top level`)
  }
})

test('the main and deep-work presets carry no interrupt key on non-comment lines', () => {
  for (const preset of ['omo-fork-chs', 'omo-sisyphus']) {
    const segment = presetSegment(preset)
    assert.ok(segment, `preset ${preset} was not identified in the patch`)
    const offenders = segment
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#') && /interrupt:/.test(line))
    assert.equal(offenders.length, 0, `preset ${preset}: ${offenders.join(' | ')}`)
  }
})

test('the eight leaf presets carry no spawn, workflow, ralph, ask-user or planning rows', () => {
  for (const preset of PRESET_IDS) {
    const segment = presetSegment(preset)
    assert.ok(segment, `preset ${preset} was not identified in the patch`)
    const nonComment = segment
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n')
    for (const forbidden of FORBIDDEN_WHOLE_VALUES) {
      assert.ok(!nonComment.includes(forbidden), `preset ${preset} mounts a whole-value ${forbidden} row`)
    }
    assert.ok(!nonComment.includes('agent-team'), `preset ${preset} mounts an agent-team row`)
  }
})
