import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..', '..')
const SCRATCH_ROOT = process.env.OMO_SCRATCH_ROOT || join(ROOT, '.dsh-verify', 'scratch')

export function scratchDir(prefix) {
  mkdirSync(SCRATCH_ROOT, { recursive: true })
  return mkdtempSync(join(SCRATCH_ROOT, prefix))
}

export function scratchRoot() {
  mkdirSync(SCRATCH_ROOT, { recursive: true })
  return SCRATCH_ROOT
}
