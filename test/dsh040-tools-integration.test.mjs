import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { setImmediate as tick } from 'node:timers/promises'
import { createPtcModeGate } from '../ptc-mode-gate.mjs'
import * as toolGate from '../tool-gate.mjs'

const ALLOW_ALPHA_MESSAGE = 'enabled 1 tools from alpha; they will appear in the next step'
const DENIED_ONDEMAND = 'tool-gate: MCP server "ondemand" is not enabled for this session; call enable_mcp({ server: "ondemand" }) first'

function textOf(content) {
  return (content ?? []).filter((block) => block.type === 'text').map((block) => block.text).join('\n')
}

async function createHarness(t, mod, { ptc }) {
  const { Context } = mod('cordis')
  const scope = mod('dsh-scope')
  const host = new Context()
  const handles = []
  t.after(async () => {
    for (const stop of handles.reverse()) {
      try { await stop?.() } catch { /* best-effort teardown */ }
    }
  })
  const mountOn = async (ctx, module) => {
    const plugin = typeof module === 'function' ? module : module.default ?? (typeof module.apply === 'function'
      ? { name: module.name, inject: module.inject, Config: module.Config, apply: module.apply }
      : module)
    const fiber = ctx.plugin(plugin)
    handles.push(() => fiber.dispose())
    await fiber.inertia
    return fiber
  }
  const tmpCwd = mkdtempSync(join(tmpdir(), 'omo-dsh040-tools-'))
  mkdirSync(join(tmpCwd, '.dsh'), { recursive: true })
  writeFileSync(join(tmpCwd, '.dsh', 'mcp-servers.json'), JSON.stringify({ allow: ['alpha', 'ondemand'], deny: ['beta'] }))
  host.provide('workingDirectory', { ensure: async (agent, signal) => tmpCwd })
  host.provide('loader', {
    entries: () => ['alpha', 'ondemand', 'beta'].map((name) => ({
      options: { id: 'panel-mcp-' + name, name: '@deepseek-ai/dsh-mcp-client', config: { serverName: name } },
    })),
  })
  const runs = []
  const ptcRuntime = {
    language: 'typescript',
    isolation: 'process',
    programFormat: 'function-body',
    sandboxMode: undefined,
    retainsState: false,
    timeout: { defaultMs: 5000, maxMs: 5000 },
    executionInstructions: '',
    release() { return Promise.resolve() },
    resolve(request) { return { ...request, cwd: tmpCwd, timeoutMs: request.timeoutMs ?? 5000 } },
    async run(spec) {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
      const table = Object.create(null)
      for (const [name, fn] of Object.entries(spec.bindings[0].functions)) {
        table[name] = async (args) => {
          const out = await fn(args)
          return out && typeof out === 'object' && 'value' in out ? out.value : out
        }
      }
      try {
        const result = await new AsyncFunction('tools', spec.program)(table)
        runs.push(result)
        return { value: result, output: [] }
      } catch (error) {
        return { output: [], error: { kind: 'exception', message: String(error?.message ?? error) } }
      }
    },
  }
  if (ptc) {
    host.provide('ptcRuntime', ptcRuntime)
    host.provide('omoPtcMode', Object.freeze({ version: 1 }))
  }
  // Real DSH 0.4 session stack, agent, prompt and tools services.
  for (const name of ['dsh-session-data-persisted', 'dsh-session-store', 'dsh-session-projection', 'dsh-agent', 'dsh-system-prompt', 'dsh-tools']) {
    await mountOn(host, mod(name).default ?? mod(name))
  }
  assert.ok(host.get('systemPrompt'), 'systemPrompt service active')
  assert.ok(host.get('tools'), 'tools service active')
  const { defineTool } = mod('dsh-tools')
  const fake = (name, value) => defineTool({
    name,
    description: 'fixture ' + name,
    parameters: {},
    output: {
      schema: { type: 'json' },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
    execute: async () => value,
  })
  const presetKey = {}
  const preset = scope.createScope(host, presetKey)
  handles.push(() => preset.dispose())
  const registerOn = async (ctx, definitions) => await mountOn(ctx, {
    name: 'fixture-tool-registrar',
    inject: ['tools'],
    apply(scoped) { for (const definition of definitions) scoped.tools.register(definition) },
  })
  await registerOn(preset.ctx, [
    fake('mcp__alpha__echo', { server: 'alpha' }),
    fake('mcp__beta__echo', { server: 'beta' }),
  ])
  const ondemandLoader = () => fake('mcp__ondemand__load_tools', 'loaded')
  const id = ptc ? 'fixture-agent-ptc' : 'fixture-agent-native'
  const agent = {
    id,
    ctx: undefined,
    session: {
      id,
      header: Object.freeze({ id, cwd: tmpCwd }),
      append() {},
    },
  }
  const agentScope = scope.createScope(preset.ctx, agent, { parent: presetKey })
  agent.ctx = agentScope.ctx
  handles.push(() => agentScope.dispose())
  const signal = AbortSignal.timeout(10000)
  return { host, preset, presetKey, agent, tmpCwd, runs, ptcRuntime, mountOn, registerOn, ondemandLoader, defineTool, signal }
}

async function attachAndSettle(host, agent) {
  host.emit('agent/created', { agent })
  for (let index = 0; index < 20; index += 1) await tick()
}

function assertNoServiceLeak(host, preset, leakedServices) {
  assert.deepEqual(leakedServices(preset.ctx, preset.ctx.fiber), [])
  assert.equal(host.get('omoToolRouter'), undefined)
  assert.equal(host.get('omoMcpPolicy'), undefined)
  assert.equal(preset.ctx.get('omoToolRouter'), undefined)
  assert.equal(preset.ctx.get('omoMcpPolicy'), undefined)
}
test('real DSH 0.4.0-rc.2 ToolsService: native mask, PTC binding filter, on-demand guard and raw inventory', {
  skip: !process.env.DSH_BIN && 'DSH_BIN absent; installed-runtime fixture not run',
}, async (t) => {
  const req = createRequire(process.env.DSH_BIN)
  const mod = (name) => req('@deepseek-ai/' + name)
  const installed = JSON.parse(readFileSync(req.resolve('@deepseek-ai/dsh/package.json'), 'utf8'))
  assert.equal(installed.version, '0.4.0-rc.2', 'integration harness must run against the 0.4.0-rc.2 runtime')
  const leakedServices = mod('dsh-agent-preset-registry').leakedServices

  // Harness A: real native root selected by dsh-tool-registry-native.
  const native = await createHarness(t, mod, { ptc: false })
  {
    const { host, preset, agent, mountOn, registerOn, signal } = native
    await mountOn(preset.ctx, mod('dsh-tool-registry-native'))
    assert.notEqual(host.tools.get('mcp__alpha__echo', agent), undefined, 'native root selected before the mask attaches')
    await mountOn(preset.ctx, { name: toolGate.name, inject: toolGate.inject, apply: toolGate.apply })
    await attachAndSettle(host, agent)
    const initial = host.tools.getAll(agent).map((tool) => tool.name)
    assert.equal(initial.some((name) => name.startsWith('mcp__')), false, 'initial native listing hides every MCP tool')
    assert.ok(initial.includes('list_mcp_servers'), 'non-MCP list_mcp_servers stays visible')
    const enabled = await host.tools.execute({
      agent,
      signal,
      calls: [{ type: 'tool-call', id: 'enable-1', name: 'enable_mcp', arguments: JSON.stringify({ server: 'alpha' }) }],
    })
    const enableResult = enabled.results[0].result
    assert.equal(enableResult.isError, false, textOf(enableResult.content))
    assert.equal(textOf(enableResult.content), ALLOW_ALPHA_MESSAGE)
    const afterEnable = host.tools.getAll(agent).map((tool) => tool.name)
    assert.ok(afterEnable.includes('mcp__alpha__echo'), 'enabled alpha tool becomes visible')
    assert.equal(afterEnable.includes('mcp__beta__echo'), false, 'beta is denied by workspace config')
    assert.equal(afterEnable.includes('mcp__ondemand__load_tools'), false, 'ondemand loader is still masked')
    // Own agent-scope registration is deliberately visible; it reaches the guard.
    await registerOn(agent.ctx, [native.ondemandLoader()])
    const batch = await host.tools.execute({
      agent,
      signal: signal,
      calls: [{ type: 'tool-call', id: 'call-1', name: 'mcp__ondemand__load_tools', arguments: JSON.stringify({ tools: ['x'] }) }],
    })
    const denied = batch.results[0].result
    assert.equal(denied.isError, true, 'the guard refuses the on-demand loader before execution')
    assert.ok(textOf(denied.content).includes(DENIED_ONDEMAND), textOf(denied.content))
    // Re-read the raw inventory through the public API after the mask has been lifted.
    const reread = host.tools.getAll(agent).map((tool) => tool.name)
    assert.ok(reread.includes('mcp__alpha__echo'))
    assert.equal(reread.some((name) => name.startsWith('mcp__ondemand__load_tools')), true, 'own registration stays visible')
    assertNoServiceLeak(host, preset, leakedServices)
  }

  // Harness B: real PTC root created by ptc-mode-gate over the official registries.
  const ptc = await createHarness(t, mod, { ptc: true })
  {
    const { host, preset, agent, mountOn, registerOn, runs } = ptc
    await registerOn(preset.ctx, [ptc.ondemandLoader()])
    // An agent-scope own registration is not masked by inherited restrictions;
    // only the shared MCP policy in the PTC binding filter can hide it.
    await registerOn(agent.ctx, [ptc.ondemandLoader()])
    await mountOn(preset.ctx, { name: toolGate.name, inject: toolGate.inject, apply: toolGate.apply })
    const gate = createPtcModeGate({
      loadModules: async () => ({
        NativeToolRegistry: mod('dsh-tool-registry-native').NativeToolRegistry,
        PtcToolRegistry: mod('dsh-tool-registry-ptc').PtcToolRegistry,
      }),
    })
    await mountOn(preset.ctx, gate)
    await attachAndSettle(host, agent)
    assert.notEqual(host.tools.get('run_code', agent), undefined, 'run_code is the PTC root entry')
    assert.deepEqual(host.tools.getAll(agent).map((tool) => tool.name), ['run_code'])
    const signal = AbortSignal.timeout(10000)
    const enable = await host.tools.execute({
      agent,
      signal,
      calls: [{ type: 'tool-call', id: 'ptc-1', name: 'run_code', arguments: JSON.stringify({ code: "return await tools.enable_mcp({ server: 'alpha' })", description: 'enable alpha' }) }],
    })
    assert.equal(enable.results[0].result.isError, false, textOf(enable.results[0].result.content))
    assert.equal(runs.at(-1).message, ALLOW_ALPHA_MESSAGE)
    const listed = await host.tools.execute({
      agent,
      signal,
      calls: [{ type: 'tool-call', id: 'ptc-2', name: 'run_code', arguments: JSON.stringify({ code: 'return await tools.list_mcp_servers({})', description: 'list MCP servers' }) }],
    })
    assert.equal(listed.results[0].result.isError, false, textOf(listed.results[0].result.content))
    assert.deepEqual(runs.at(-1).servers, [
      { server: 'alpha', connected: true, toolCount: 1, enabled: true },
      { server: 'ondemand', connected: true, toolCount: 1, enabled: false },
    ])
    const typed = await host.tools.execute({
      agent,
      signal,
      calls: [{ type: 'tool-call', id: 'ptc-3', name: 'run_code', arguments: JSON.stringify({ code: 'return { alpha: typeof tools.mcp__alpha__echo, beta: typeof tools.mcp__beta__echo, ondemand: typeof tools.mcp__ondemand__load_tools }', description: 'inspect available bindings' }) }],
    })
    assert.equal(typed.results[0].result.isError, false, textOf(typed.results[0].result.content))
    assert.deepEqual(runs.at(-1), { alpha: 'function', beta: 'undefined', ondemand: 'undefined' })
    const echo = await host.tools.execute({
      agent,
      signal,
      calls: [{ type: 'tool-call', id: 'ptc-4', name: 'run_code', arguments: JSON.stringify({ code: 'return await tools.mcp__alpha__echo({})', description: 'call alpha echo' }) }],
    })
    assert.equal(echo.results[0].result.isError, false, textOf(echo.results[0].result.content))
    assert.deepEqual(runs.at(-1), { server: 'alpha' })
    const denial = host.tools.checkGuards({ name: 'mcp__ondemand__load_tools', agent })
    assert.equal(denial?.reason, DENIED_ONDEMAND)
    assertNoServiceLeak(host, preset, leakedServices)
  }
  t.diagnostic(JSON.stringify({ nativeRuns: native.runs.length, ptcRuns: ptc.runs.length }))
})
