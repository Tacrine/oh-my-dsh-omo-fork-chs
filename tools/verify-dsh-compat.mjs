import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = resolve(import.meta.dirname, '..')
const EVIDENCE = join(ROOT, '.dsh', 'evidence', 'rc03-adaptation')
const SCRATCH = join(ROOT, '.dsh-verify', 'scratch')
const versions = ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.4.0-rc.2']
const MAX_FAILED_TESTS = 20
const MAX_OUTPUT_TAIL_BYTES = 4096

function arg(name) {
  const index = process.argv.indexOf(name)
  return index < 0 ? undefined : process.argv[index + 1]
}

function insideWorkspace(path) {
  let realPath
  try { realPath = realpathSync(path) } catch { return false }
  const relativePath = relative(realpathSync(ROOT), realPath)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

function redact(value) {
  let text = String(value ?? '')
  if (ROOT) text = text.split(ROOT).join('<workspace>')
  text = text.replace(/[A-Za-z]:[\\/][^\s"']+/g, '<path>')
  text = text.replace(/\/(?:home|Users|runner|opt|tmp|workspace)[^\s"']*/g, '<path>')
  text = text.replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1<redacted>')
  text = text.replace(/((?:token|secret|password|authorization|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '$1<redacted>')
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
}

function boundedTail(value) {
  const bytes = Buffer.from(redact(value))
  if (bytes.length <= MAX_OUTPUT_TAIL_BYTES) return bytes.toString('utf8')
  const marker = Buffer.from('[truncated]\n')
  return Buffer.concat([marker, bytes.subarray(bytes.length - MAX_OUTPUT_TAIL_BYTES + marker.length)]).toString('utf8')
}

function failedTestTitle(line) {
  const trimmed = line.trim()
  if (/^not ok\b/i.test(trimmed)) {
    return trimmed.replace(/^not ok\b\s*(?:\d+\s*)?(?:-\s*)?/i, '').replace(/\s+#\s.*$/, '').trim() || trimmed
  }
  return trimmed.replace(/^✖\s*/u, '').trim() || trimmed
}

function parseFailedTests(stdout) {
  const failedTests = []
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!/^not ok\b/i.test(trimmed) && !/^✖(?:\s|$)/u.test(trimmed)) continue
    const title = redact(failedTestTitle(line))
    if (title && !failedTests.includes(title)) failedTests.push(title)
    if (failedTests.length >= MAX_FAILED_TESTS) break
  }
  return failedTests
}

function writeEvidence(version, result) {
  mkdirSync(EVIDENCE, { recursive: true })
  const identity = arg('--cell-id') ?? 'local'
  const path = join(EVIDENCE, `5-runtime-${version}-${identity.replace(/[^A-Za-z0-9._-]+/g, '_')}.json`)
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`)
  return path
}

const version = arg('--version')
if (!versions.includes(version)) {
  process.stderr.write(`BLOCKED: unsupported or unpublished runtime ${String(version)}\n`)
  writeEvidence(version ?? 'unknown', { version, status: 'blocked', reason: 'unsupported or unpublished runtime', exitCodes: { runner: 2 }, pass: 0, fail: 0, skip: 0, failed_tests: [], output_tail: '' })
  process.exitCode = 2
} else {
  const requestedRuntime = arg('--runtime') ?? process.env.DSH_RUNTIME ?? join(ROOT, '.dsh-verify', 'runtimes', version, 'node_modules')
  let runtime
  try { runtime = realpathSync(requestedRuntime) } catch {
    process.stderr.write(`BLOCKED: runtime path does not resolve: ${requestedRuntime}\n`)
    writeEvidence(version, { version, runtime_path: requestedRuntime, status: 'blocked', reason: 'runtime path does not resolve', exitCodes: { runner: 2 }, pass: 0, fail: 0, skip: 0, failed_tests: [], output_tail: '' })
    process.exitCode = 2
  }
  if (runtime === undefined) {
    // Evidence and exit code written above.
  } else {
  if (!insideWorkspace(runtime)) {
    process.stderr.write(`BLOCKED: runtime outside workspace: ${runtime}\n`)
    process.exitCode = 2
  } else {
    mkdirSync(SCRATCH, { recursive: true })
    const runtimeManifest = join(runtime, '@deepseek-ai', 'dsh', 'package.json')
    const result = {
      version,
      cell_id: arg('--cell-id') ?? 'local',
      runtime_path: runtime,
      status: 'blocked',
      exitCodes: {},
      pass: 0,
      fail: 0,
      skip: 0,
      failed_tests: [],
      output_tail: '',
      dump: { preset: 0, rootGoal: 0 },
      goalCalls: { create_goal: false, get_goal: false, update_goal: false, command: false, childRejected: false },
      stderrBytes: 0,
      retainedScratchPaths: [SCRATCH],
    }
    if (!existsSync(runtimeManifest)) {
      result.reason = `runtime manifest missing: ${runtimeManifest}`
      writeEvidence(version, result)
      process.stderr.write(`BLOCKED: ${result.reason}\n`)
      process.exitCode = 2
    } else {
      const installed = JSON.parse(readFileSync(runtimeManifest, 'utf8')).version
      result.installed_version = installed
      if (installed !== version) {
        result.reason = `runtime version mismatch: expected ${version}, got ${installed}`
        writeEvidence(version, result)
        process.stderr.write(`FAIL: ${result.reason}\n`)
        process.exitCode = 1
      } else {
        const bin = join(runtime, '@deepseek-ai', 'dsh', 'lib', 'bin.js')
        const hookPath = join(SCRATCH, `context-hook-${version}.cjs`)
        writeFileSync(hookPath, [
          "const path = require('path')",
          "const cwd = process.cwd()",
          "const home = path.join(cwd, 'fixture-home')",
          "const context = [",
          "  'Active plan: ' + path.join(cwd, '.dsh', 'plans', 'verification-plan.md'),",
          "  'Read skills: ' + path.join(home, 'skills'),",
          "  'Follow its Todos and Final verification wave.',",
          "  'Verify the fixture bootstrap.',",
          "  'Recovery fixture: resume task 41.',",
          "  'Preserve the workspace fixtures.'",
          "].join('\\n')",
          "process.stdout.write(JSON.stringify({ hookSpecificOutput: { additionalContext: context } }))",
        ].join('\n'))
        const env = { ...process.env, DSH_BIN: bin, DSH_TEST_CONTEXT_HOOK: hookPath, OMO_VERIFY_TMP_ROOT: SCRATCH, OMO_SCRATCH_ROOT: SCRATCH }
        const testFiles = ['test/sisyphus-goal-role.test.mjs', 'test/first-request-context.test.mjs', 'test/real-install-verify.test.mjs']
        if (version === '0.4.0-rc.2') testFiles.push('test/dsh040-tools-integration.test.mjs')
        result.tests = testFiles
        const child = spawnSync(process.execPath, ['--test', '--test-isolation=none', ...testFiles], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
        const stdout = child.stdout ?? ''
        const stderr = child.stderr ?? (child.error ? String(child.error.message) : '')
        result.output = redact(stdout)
        result.output_tail = boundedTail(stdout)
        result.failed_tests = parseFailedTests(stdout)
        result.stderr = redact(stderr)
        result.stderrBytes = Buffer.byteLength(stderr)
        result.exitCodes.tests = child.status ?? 1
        result.signal = child.signal
        result.pass = Number([...stdout.matchAll(/\bpass (\d+)/gi)].at(-1)?.[1] ?? 0)
        result.fail = Number([...stdout.matchAll(/\bfail (\d+)/gi)].at(-1)?.[1] ?? 0)
        result.skip = Number([...stdout.matchAll(/\bskip (\d+)/gi)].at(-1)?.[1] ?? 0)
        result.dump = { preset: (stdout.match(/id: omo-fork-chs/g) ?? []).length, rootGoal: (stdout.match(/sisyphus-root-goal/g) ?? []).length }
        result.goalCalls = {
          create_goal: stdout.includes('create_goal'),
          get_goal: stdout.includes('get_goal'),
          update_goal: stdout.includes('update_goal'),
          command: stdout.includes('rootCommand:true') || stdout.includes('"rootCommand":true'),
          childRejected: stdout.includes('childCommand:false') || stdout.includes('childDenied'),
        }
        result.integration = version === '0.4.0-rc.2'
          ? { file: 'test/dsh040-tools-integration.test.mjs', recorded: stdout.includes('real DSH 0.4.0-rc.2 ToolsService'), ran: result.pass > 0 }
          : { skipped: true }
        result.status = result.exitCodes.tests === 0 && result.pass > 0 && result.fail === 0 && result.skip === 0 && Object.values(result.goalCalls).every(Boolean) && (version !== '0.4.0-rc.2' || (result.integration.recorded && result.integration.ran)) ? 'pass' : 'fail'
        if (result.status !== 'pass') result.reason = 'runtime tests did not satisfy hard pass conditions'
        writeEvidence(version, result)
        if (result.status !== 'pass') process.exitCode = 1
      }
    }
  }
  }
}
