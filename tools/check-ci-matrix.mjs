import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const workflow = readFileSync(join(import.meta.dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8')
const expected = {
  dsh: ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.4.0-rc.2'],
  node: ['24.22.3', '26.13.1'],
  os: ['ubuntu-latest', 'windows-latest'],
}

function jobBlock(name) {
  const start = workflow.indexOf(`  ${name}:`)
  if (start < 0) return ''
  const rest = workflow.slice(start + name.length + 4)
  const next = rest.search(/^  [A-Za-z0-9_-]+:/m)
  return rest.slice(0, next < 0 ? rest.length : next)
}

function matrixValue(block, name) {
  const match = block.match(new RegExp(`^\\s*${name}:\\s*\\[([^\\]]+)\\]`, 'm'))
  return match ? match[1].split(',').map(value => value.trim()) : []
}

function sameValues(actual, wanted) {
  return actual.length === wanted.length && [...actual].sort().join('|') === [...wanted].sort().join('|')
}

const compat = jobBlock('compat')
const dimensions = Object.fromEntries(Object.keys(expected).map(name => [name, matrixValue(compat, name)]))
const identities = dimensions.dsh.flatMap(dsh => dimensions.node.flatMap(node => dimensions.os.map(os => `${os}-node-${node}-${dsh}`)))
const errors = []
if (!compat) errors.push('compat job missing')
for (const name of Object.keys(expected)) {
  if (!sameValues(dimensions[name], expected[name])) errors.push(`${name} matrix mismatch: ${JSON.stringify(dimensions[name])}`)
  if (new Set(dimensions[name]).size !== dimensions[name].length) errors.push(`${name} matrix contains duplicates`)
}
if (identities.length !== 24 || new Set(identities).size !== 24) errors.push('cell identities are not exactly 24 unique rows')
if (!compat.includes('tools/verify-dsh-compat.mjs')) errors.push('compat job does not invoke verify-dsh-compat.mjs')
if (!compat.includes('--cell-id')) errors.push('compat job does not pass unique --cell-id')
if (!compat.includes('matrix.os') || !compat.includes('matrix.node') || !compat.includes('matrix.dsh')) errors.push('compat cell identity omits matrix dimension')
if (!compat.includes('ci-matrix-${{ matrix.os }}-${{ matrix.node }}-${{ matrix.dsh }}')) errors.push('artifact name omits cell dimensions')
if (!compat.includes('5-runtime-${{ matrix.dsh }}-${{ matrix.os }}-node-${{ matrix.node }}-${{ matrix.dsh }}')) errors.push('artifact file path is not unique per cell')
if (!workflow.includes('expected 24 artifacts') || !workflow.includes("r.status!=='pass'") || !workflow.includes('r.skip!==0')) errors.push('compat-summary lacks strict 24/pass/no-skip assertions')

const result = { job: 'compat', dimensions, identities, cells: identities.length, expectedCells: 24, errors, status: errors.length === 0 ? 'pass' : 'fail' }
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
if (errors.length) process.exitCode = 1
