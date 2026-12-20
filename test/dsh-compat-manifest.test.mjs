import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const dshVersions = ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0']

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(value)
  assert.ok(match, `invalid version ${value}`)
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), pre: match[4]?.split('.') ?? [] }
}

function compare(left, right) {
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1
  }
  if (!left.pre.length && !right.pre.length) return 0
  if (!left.pre.length) return 1
  if (!right.pre.length) return -1
  for (let index = 0; index < Math.max(left.pre.length, right.pre.length); index += 1) {
    const a = left.pre[index]
    const b = right.pre[index]
    if (a === undefined) return -1
    if (b === undefined) return 1
    if (a === b) continue
    const aNumber = /^\d+$/.test(a)
    const bNumber = /^\d+$/.test(b)
    if (aNumber && bNumber) return Number(a) < Number(b) ? -1 : 1
    if (aNumber !== bNumber) return aNumber ? -1 : 1
    return a < b ? -1 : 1
  }
  return 0
}

function comparatorSatisfied(version, comparator) {
  const match = /^(>=|<=|>|<|=)\s*(\S+)$/.exec(comparator)
  assert.ok(match, `unsupported comparator ${comparator}`)
  const result = compare(parseVersion(version), parseVersion(match[2]))
  return ({ '>=': result >= 0, '<=': result <= 0, '>': result > 0, '<': result < 0, '=': result === 0 })[match[1]]
}

function satisfies(version, range) {
  return range.split('||').some(part => part.trim().split(/\s+/).filter(Boolean).every(token => comparatorSatisfied(version, token)))
}

test('all DSH peer ranges accept 0.3.x and reject lower DSH versions', () => {
  const peers = Object.entries(manifest.peerDependencies).filter(([name]) => name.startsWith('@deepseek-ai/dsh-'))
  assert.equal(peers.length, 25)
  for (const [name, range] of peers) {
    for (const version of dshVersions) assert.equal(satisfies(version, range), true, `${name} rejects ${version}`)
    assert.equal(satisfies('0.4.0-0', range), false, `${name} accepts 0.4.0-0`)
    assert.equal(satisfies('0.2.2-rc.5', range), false, `${name} still accepts 0.2.2-rc.5`)
  }
})

test('engines declare DSH and preserve Node range', () => {
  assert.equal(manifest.version, '0.6.1')
  assert.equal(manifest.engines.node, '^22.19.0 || >=24.0.0')
  assert.equal(satisfies('0.2.2-rc.5', manifest.engines.dsh), false)
  for (const version of dshVersions) assert.equal(satisfies(version, manifest.engines.dsh), true, `engines.dsh rejects ${version}`)
  assert.equal(satisfies('0.4.0-0', manifest.engines.dsh), false)
})
