import test from 'node:test'
import assert from 'node:assert/strict'
import * as controller from '../ptc-mode.mjs'
import {
  clearAgentMcpInventory,
  clearAgentMcpPolicy,
  createPtcModeGate,
  getAgentMcpInventory,
  isMcpToolAllowed,
  PtcModeRouter,
  setAgentMcpInventory,
  setAgentMcpPolicy,
} from '../ptc-mode-gate.mjs'
import { readFileSync } from 'node:fs'

function makeTools() {
  return {
    registrations: [],
    roots: [],
    setRoot(registry) {
      if (this.roots.length !== 0) throw new Error('only one root may be installed')
      this.roots.push(registry)
      return () => {
        this.roots.pop()
      }
    },
  }
}

function makeSystemPrompt() {
  const sections = []
  return {
    sections,
    getSectionOrder() {
      return 100
    },
    section(entry) {
      sections.push(entry)
      return () => {}
    },
  }
}

class FakeNativeRegistry {
  constructor() {
    this.tools = new Map([['native-tool', { name: 'native-tool' }]])
    this.included = []
  }

  register(tool) {
    this.tools.set(tool.name, tool)
    return () => this.tools.delete(tool.name)
  }

  include(registry) {
    this.included.push(registry)
    return () => {
      this.included = this.included.filter((value) => value !== registry)
    }
  }

  get(name) {
    return this.tools.get(name)
  }

  getAll() {
    return [...this.tools.values()]
  }
}

class FakePtcRegistry {
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.options = options
    this.tools = new Map([['run_code', { name: 'run_code' }]])
    this.included = []
  }

  register(tool) {
    this.tools.set(tool.name, tool)
    return () => this.tools.delete(tool.name)
  }

  include(registry) {
    this.included.push(registry)
    return () => {
      this.included = this.included.filter((value) => value !== registry)
    }
  }

  get(name) {
    return this.tools.get(name)
  }

  getAll() {
    return [...this.tools.values()]
  }

  bindings(scope) {
    const merged = new Map(this.tools)
    for (const registry of this.included) {
      for (const definition of registry.getAll(scope)) merged.set(definition.name, definition)
    }
    return [...merged.values()]
  }

  declaredBy(toolStep) {
    return toolStep?.declarations?.some((entry) => entry.name === 'run_code') === true
  }

  renderSdk(toolStep) {
    return toolStep ? 'PTC_SDK' : ''
  }
}

function makeCtx({ service, runtime } = {}) {
  const tools = makeTools()
  const systemPrompt = makeSystemPrompt()
  const injected = []
  let provideService = service
  const warnings = []
  const ctx = {
    tools,
    systemPrompt,
    logger: { warn(message) { warnings.push(message) } },
    warnings,
    get(name) {
      if (name === 'omoPtcMode') return provideService
      if (name === 'ptcRuntime') return runtime
      return undefined
    },
    provide(name, value) {
      if (name === 'omoPtcMode') provideService = value
    },
    effect(callback) {
      return callback()
    },
    inject(deps, callback) {
      injected.push({ deps, callback })
      return { dispose: () => {} }
    },
    injected,
  }
  return ctx
}

/** Run the inject callback with a scoped context whose effects can be withdrawn. */
function activateScopedService(ctx) {
  const effects = []
  const scoped = {
    get: ctx.get,
    tools: ctx.tools,
    systemPrompt: ctx.systemPrompt,
    effect(callback) {
      const disposer = callback()
      effects.push(disposer)
      return disposer
    },
  }
  ctx.injected[0].callback(scoped)
  return () => {
    for (const disposer of effects.reverse()) disposer?.()
  }
}

function loadFakeModules() {
  return Promise.resolve({ NativeToolRegistry: FakeNativeRegistry, PtcToolRegistry: FakePtcRegistry })
}

test('controller publishes a frozen service and does not export Config', () => {
  assert.equal(controller.name, 'ptc-mode')
  assert.deepEqual(controller.inject, [])
  assert.equal('Config' in controller, false)
  const ctx = makeCtx()
  controller.apply(ctx)
  assert.equal(ctx.get('omoPtcMode')?.version, 1)
  assert.ok(Object.isFrozen(ctx.get('omoPtcMode')))
})

test('gate installs one resident root and keeps native-fallback active without a service', async () => {
  const ctx = makeCtx({ service: undefined, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  assert.equal(ctx.tools.roots.length, 1)
  const router = ctx.tools.roots[0]
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['native-tool'])
  assert.equal(router.usePtc, false)
  assert.equal(router.activeBackend, router.native)
})

test('sync-transition service switch is synchronous and never-unavailable', async () => {
  const ctx = makeCtx({ service: { version: 1 }, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  const router = ctx.tools.roots[0]
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['run_code'])

  const disposeService = activateScopedService(ctx)
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['run_code'])
  disposeService()
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['native-tool'])

  const disposeAgain = activateScopedService(ctx)
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['run_code'])
  disposeAgain()
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['native-tool'])
})

test('hundred synchronous switches never raise from tools/change readers', async () => {
  const ctx = makeCtx({ service: { version: 1 }, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  const router = ctx.tools.roots[0]
  let errors = 0
  for (let i = 0; i < 100; i += 1) {
    router.setPtc(i % 2 === 0)
    try {
      router.getAll()
    } catch {
      errors += 1
    }
  }
  assert.equal(errors, 0)
  assert.equal(router.getAll().length, 1)
})

test('include disposer removes both backend inclusions and register routes to both', async () => {
  const ctx = makeCtx({ service: { version: 1 }, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  const router = ctx.tools.roots[0]
  const registrations = { get: () => undefined, getAll: () => [] }
  const dispose = router.include(registrations)
  assert.equal(router.native.included.length, 1)
  assert.equal(router.ptc.included.length, 1)
  dispose()
  assert.equal(router.native.included.length, 0)
  assert.equal(router.ptc.included.length, 0)

  const tool = { name: 'extra-tool' }
  const remove = router.register(tool)
  assert.equal(router.native.tools.size, 2)
  assert.equal(router.ptc.tools.size, 2)
  remove()
  assert.equal(router.native.tools.size, 1)
  assert.equal(router.ptc.tools.size, 1)
})

test('PTC backend is constructed with official apply semantics', async () => {
  let captured = null
  class CapturedPtcRegistry extends FakePtcRegistry {
    constructor(ctx, options) {
      super(ctx, options)
      captured = options
    }
  }
  const ctx = makeCtx({ service: { version: 1 }, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({
    loadModules: async () => ({ NativeToolRegistry: FakeNativeRegistry, PtcToolRegistry: CapturedPtcRegistry }),
  })
  await gate.apply(ctx)
  assert.deepEqual(captured, { name: 'run_code', host: 'bound' })
})

test('legacy-unmount-fails: unmount-only root supervisor throws ToolRegistryUnavailableError', async () => {
  class NaiveRootsService {
    constructor() {
      this.roots = new Map()
    }

    setRoot(registry) {
      const key = {}
      this.roots.set(key, { registry })
      return () => {
        this.roots.set(key, { registry: undefined })
      }
    }

    getAll() {
      const record = [...this.roots.values()].find((entry) => entry !== undefined)
      if (record?.registry === undefined) throw new Error('ToolRegistryUnavailableError')
      return record.registry.getAll()
    }
  }

  const native = new FakeNativeRegistry()
  const service = new NaiveRootsService()
  const dispose = service.setRoot(native)
  service.getAll()
  dispose()
  assert.throws(() => service.getAll(), /ToolRegistryUnavailableError/)
})

test('register and include are forwarded with the complete ToolRegistry interface', () => {
  const router = new PtcModeRouter(new FakeNativeRegistry(), new FakePtcRegistry())
  assert.equal(typeof router.register, 'function')
  assert.equal(typeof router.include, 'function')
  assert.equal(typeof router.get, 'function')
  assert.equal(typeof router.getAll, 'function')
})

test('only the public SDK section is registered and renders only when PTC is active', async () => {
  const ctx = makeCtx({ service: undefined, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  assert.deepEqual(ctx.systemPrompt.sections.map((section) => section.name), ['tools:sdk'])
  const sdk = ctx.systemPrompt.sections[0]
  assert.equal(sdk.text({ toolStep: undefined }), '')
  const router = ctx.tools.roots[0]
  router.setPtc(true)
  assert.equal(sdk.text({ toolStep: { declarations: [{ name: 'run_code' }] } }), 'PTC_SDK')
})

test('gate source does not copy private PTC-only instruction or register its section name', () => {
  const source = readFileSync(new URL('../ptc-mode-gate.mjs', import.meta.url), 'utf8')
  assert.equal(source.includes('tools:ptc-only'), false)
  assert.equal(source.includes('is the only tool you can call directly'), false)
})

test('failed PTC backend initialization stays on native and logs the error', async () => {
  class FailingPtcRegistry {
    constructor() {
      throw new Error('ptc backend construction failed')
    }
  }
  const ctx = makeCtx({ service: { version: 1 }, runtime: { type: 'typescript' } })
  const gate = createPtcModeGate({
    loadModules: async () => ({ NativeToolRegistry: FakeNativeRegistry, PtcToolRegistry: FailingPtcRegistry }),
  })
  await gate.apply(ctx)
  const router = ctx.tools.roots[0]
  assert.equal(router.ptc, null)
  assert.equal(router.usePtc, false)
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['native-tool'])
  assert.match(ctx.warnings.join('\n'), /PTC backend unavailable.*ptc backend construction failed/)
  const sdk = ctx.systemPrompt.sections.find((section) => section.name === 'tools:sdk')
  assert.equal(sdk.text({ toolStep: { declarations: [{ name: 'run_code' }] } }), '')
})

test('without a PTC runtime the router keeps the native branch and logs the reason', async () => {
  const ctx = makeCtx({ service: { version: 1 }, runtime: undefined })
  const gate = createPtcModeGate({ loadModules: loadFakeModules })
  await gate.apply(ctx)
  const router = ctx.tools.roots[0]
  assert.equal(router.ptc, null)
  assert.equal(router.usePtc, false)
  assert.deepEqual(router.getAll().map((tool) => tool.name), ['native-tool'])
  assert.match(ctx.warnings.join('\n'), /ptcRuntime unavailable/)
})


test('shared MCP policy fails closed and isolates per agent', () => {
  const stranger = {}
  assert.equal(isMcpToolAllowed(stranger, 'read'), true)
  assert.equal(isMcpToolAllowed(stranger, 'mcp__alpha__echo'), false)
  assert.equal(isMcpToolAllowed(undefined, 'mcp__alpha__echo'), false)
  setAgentMcpPolicy(stranger, { allows: (name) => name === 'mcp__alpha__echo' })
  assert.equal(isMcpToolAllowed(stranger, 'mcp__alpha__echo'), true)
  assert.equal(isMcpToolAllowed(stranger, 'mcp__beta__echo'), false)
  const other = {}
  assert.equal(isMcpToolAllowed(other, 'mcp__alpha__echo'), false)
  setAgentMcpPolicy(stranger, { allows: () => { throw new Error('boom') } })
  assert.equal(isMcpToolAllowed(stranger, 'mcp__alpha__echo'), false)
  setAgentMcpPolicy(stranger, { allows: () => 'yes' })
  assert.equal(isMcpToolAllowed(stranger, 'mcp__alpha__echo'), false)
  clearAgentMcpPolicy(stranger)
  assert.equal(isMcpToolAllowed(stranger, 'mcp__alpha__echo'), false)

  setAgentMcpInventory(stranger, ['mcp__alpha__echo'])
  assert.deepEqual(getAgentMcpInventory(stranger), ['mcp__alpha__echo'])
  setAgentMcpInventory(stranger, [])
  assert.deepEqual(getAgentMcpInventory(stranger), ['mcp__alpha__echo'])
  clearAgentMcpInventory(stranger)
  assert.equal(getAgentMcpInventory(stranger), undefined)
})

test('inventory merges native, raw sources, and PTC bindings without duplicates', () => {
  const native = new FakeNativeRegistry()
  const ptc = new FakePtcRegistry({}, { name: 'run_code' })
  const router = new PtcModeRouter(native, ptc)
  const rawSource = {
    get(name) {
      return this.getAll().find((tool) => tool.name === name)
    },
    getAll() {
      return [
        { name: 'native-tool' },
        { name: 'mcp__disabled__echo' },
        { name: 'raw-only' },
      ]
    },
  }
  router.include(rawSource)
  assert.equal(native.included[0], rawSource)
  assert.notEqual(ptc.included[0], rawSource, 'PTC receives the filtered wrapper')
  const agent = { id: 'agent-a' }
  const names = router.inventory(agent).map((tool) => tool.name)
  assert.deepEqual(names.slice().sort(), ['mcp__disabled__echo', 'native-tool', 'raw-only', 'run_code'])
  assert.deepEqual(getAgentMcpInventory(agent), names)
  assert.equal(router.getAll(agent).map((tool) => tool.name).join(','), 'native-tool')
  assert.ok(getAgentMcpInventory(agent).includes('mcp__disabled__echo'))
})

test('inventory without a PTC backend returns only the native backend', () => {
  const router = new PtcModeRouter(new FakeNativeRegistry(), null)
  const agent = { id: 'agent-a' }
  assert.deepEqual(router.inventory(agent).map((tool) => tool.name), ['native-tool'])
  assert.deepEqual(getAgentMcpInventory(agent), ['native-tool'])
  assert.equal(router.getAll(agent).map((tool) => tool.name).join(','), 'native-tool')
})

test('PTC bindings hide unauthorized MCP tools per agent and keep run_code visible', () => {
  const native = new FakeNativeRegistry()
  const ptc = new FakePtcRegistry({}, { name: 'run_code' })
  const router = new PtcModeRouter(native, ptc)
  router.setPtc(true)
  router.include({
    get(name) {
      return this.getAll().find((tool) => tool.name === name)
    },
    getAll() {
      return [
        { name: 'mcp__alpha__echo' },
        { name: 'mcp__beta__echo' },
        { name: 'plain' },
      ]
    },
  })
  const first = { id: 'agent-a' }
  const second = { id: 'agent-b' }
  assert.equal(router.getAll(first).map((tool) => tool.name).join(','), 'run_code')
  assert.deepEqual(ptc.bindings(first).map((tool) => tool.name).sort(), ['plain', 'run_code'])
  assert.ok(getAgentMcpInventory(first).includes('mcp__alpha__echo'))
  assert.ok(getAgentMcpInventory(first).includes('mcp__beta__echo'))
  assert.ok(getAgentMcpInventory(first).includes('plain'))
  assert.ok(getAgentMcpInventory(first).includes('run_code'))

  setAgentMcpPolicy(first, { allows: (name) => name === 'mcp__alpha__echo' })
  setAgentMcpPolicy(second, { allows: (name) => name === 'mcp__beta__echo' })
  assert.deepEqual(ptc.bindings(first).map((tool) => tool.name).sort(), ['mcp__alpha__echo', 'plain', 'run_code'])
  assert.deepEqual(ptc.bindings(second).map((tool) => tool.name).sort(), ['mcp__beta__echo', 'plain', 'run_code'])
  assert.equal(router.getAll(first).map((tool) => tool.name).join(','), 'run_code')
  clearAgentMcpPolicy(first)
  clearAgentMcpPolicy(second)
  clearAgentMcpInventory(first)
  clearAgentMcpInventory(second)
})

test('setBindingFilter can only narrow PTC bindings and its disposer restores the default', () => {
  const native = new FakeNativeRegistry()
  const ptc = new FakePtcRegistry({}, { name: 'run_code' })
  const router = new PtcModeRouter(native, ptc)
  router.setPtc(true)
  router.include({
    get(name) {
      return this.getAll().find((tool) => tool.name === name)
    },
    getAll() {
      return [{ name: 'mcp__alpha__echo' }, { name: 'mcp__beta__echo' }, { name: 'plain' }]
    },
  })
  const agent = { id: 'agent-a' }
  setAgentMcpPolicy(agent, { allows: (name) => name === 'mcp__alpha__echo' })
  const widen = router.setBindingFilter(() => true)
  assert.deepEqual(ptc.bindings(agent).map((tool) => tool.name).sort(), ['mcp__alpha__echo', 'plain', 'run_code'])
  const denyExtra = router.setBindingFilter((definition) => definition.name !== 'plain')
  assert.deepEqual(ptc.bindings(agent).map((tool) => tool.name).sort(), ['mcp__alpha__echo', 'run_code'])
  assert.deepEqual(ptc.bindings({ id: 'other' }).map((tool) => tool.name).sort(), ['run_code'])
  denyExtra()
  assert.deepEqual(ptc.bindings(agent).map((tool) => tool.name).sort(), ['mcp__alpha__echo', 'plain', 'run_code'])
  widen()
  assert.deepEqual(ptc.bindings(agent).map((tool) => tool.name).sort(), ['mcp__alpha__echo', 'plain', 'run_code'])
  clearAgentMcpPolicy(agent)
  clearAgentMcpInventory(agent)
})

test('PTC gate source exposes the shared handoff without leaking Cordis services', () => {
  const source = readFileSync(new URL('../ptc-mode-gate.mjs', import.meta.url), 'utf8')
  for (const name of ['setAgentMcpPolicy', 'isMcpToolAllowed', 'getAgentMcpInventory']) {
    assert.ok(source.includes(name), 'missing export ' + name)
  }
  for (const forbidden of [
    "ctx.provide('omoToolRouter'",
    "ctx.provide('omoMcpPolicy'",
    "ctx.isolate('omoToolRouter'",
    "ctx.isolate('omoMcpPolicy'",
  ]) {
    assert.equal(source.includes(forbidden), false, 'unexpected ' + forbidden)
  }
})
