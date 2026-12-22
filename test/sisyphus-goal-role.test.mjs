import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setImmediate as tick } from 'node:timers/promises'
import { install } from '../lib/sisyphus-root-goal.mjs'

const names = ['create_goal', 'get_goal', 'update_goal']
const role = 'omo-sisyphus'
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))

test('adapter is exported and packaged', () => {
  assert.equal(manifest.exports['./sisyphus-root-goal'], './lib/sisyphus-root-goal.mjs')
  assert.ok(manifest.files.includes('lib/sisyphus-root-goal.mjs'))
})

// Dependency-free lifecycle and fail-closed tests run even without a DSH installation.
test('root-only binding rejects incomplete lineage, wrong scope, stale callbacks and duplicate notices', () => {
  const owner = {}, live = new Map(), events = {}, changes = []
  let release
  const ctx = {
    key: owner, sessions: { get: id => id === 'detached' ? undefined : live.get(id)?.session }, agents: { get: id => live.get(id), list: () => [...live.values()] },
    agentPresets: { composedPreset: context => context.preset },
    on: (name, fn) => { events[name] = fn }, effect: fn => { release = fn() },
  }
  const scope = { scopeOf: context => context.key, scopeParentOf: agent => agent.parent }
  function agent(id, fields, parent = owner, preset = role) {
    const tools = new Map(), commands = new Map()
    const local = { preset, tools: { register(def, opts) {
      assert.ok(!tools.has(def.name))
      tools.set(def.name, { def, opts })
      events['tools/change']?.()
      return () => tools.delete(def.name)
    } }, commands: { register(def) {
      commands.set(def.name, def)
      return () => commands.delete(def.name)
    } }, systemPrompt: {} }
    const a = { id, parent, ctx: local, session: { id, header: Object.freeze({ id, version: 4, createdAt: 1, isSeeded: false, ...fields }) }, tools, commands }
    local.get = key => local[key]
    local.key = a
    live.set(id, a)
    return a
  }
  const root = agent('root', { delegationDepth: 0 })
  const denied = [
    agent('child', { delegationDepth: 1, origin: 'subagent', parentSession: 'atlas' }),
    agent('invalid-depth', { delegationDepth: null }), agent('negative-depth', { delegationDepth: -1 }), agent('contradictory', { delegationDepth: 0, origin: 'subagent' }),
    agent('lineage', { delegationDepth: 0, parentSession: 'atlas' }),
    agent('other-revision', { delegationDepth: 0 }, {}),
    agent('other-preset', { delegationDepth: 0 }, owner, 'omo-fork-chs'),
    agent('wrong-header', { id: 'root', delegationDepth: 0 }),
  ]
  const sparse = agent('sparse', {})
  sparse.session.header = Object.freeze({ id: sparse.id })
  const mutable = agent('mutable', { delegationDepth: 0 })
  mutable.session.header = { ...mutable.session.header }
  denied.push(sparse, mutable, agent('detached', {}), agent('contradictory-origin', { origin: 'subagent' }),
    agent('contradictory-parent', { parentSession: 'atlas' }), agent('invalid-type', { delegationDepth: '0' }),
    agent('undefined-depth', { delegationDepth: undefined }))
  install(ctx, scope,
    services => names.forEach(name => services.tools.register({ name, execute: () => changes.push(name) })),
    services => services.commands.register({ name: 'goal', handler: () => changes.push('/goal') }))
  events['agent/created']()
  assert.deepEqual([...root.tools.keys()], names)
  const [child] = denied
  for (const a of denied) {
    assert.equal(a.commands.has('goal'), false)
    for (const name of names) assert.equal(a.tools.has(name), false)
  }
  const saved = [...root.tools.values()], cmd = root.commands.get('goal')
  for (const { def, opts } of saved) {
    assert.equal(opts.when({ agent: root }), true)
    assert.equal(opts.when({ agent: child }), false)
    assert.throws(() => def.execute({}, { agent: child }), /bound deep-work root/)
  }
  assert.throws(() => cmd.handler({ agent: child }), /bound deep-work root/)
  root.ctx.preset = 'omo-fork-chs'
  events['tools/change']()
  assert.equal(root.tools.size, 0)
  assert.equal(root.commands.size, 0)
  root.ctx.preset = role
  events['tools/change']()
  assert.equal(root.tools.size, 3)
  assert.throws(() => saved[0].def.execute({}, { agent: root }), /bound deep-work root/)
  events['agent/disposed']({ agent: root })
  assert.equal(root.tools.size, 0)
  release()
  assert.deepEqual(changes, [])
})

test('unloading live roots revokes every callback and attempts every disposer once', async () => {
  const owner = {}, agents = new Map(), trace = [], cached = [], active = new Set()
  const fault = new Error('injected disposer failure')
  let release
  for (const id of ['first', 'second']) {
    const header = Object.freeze({ id, version: 4, createdAt: 1, isSeeded: false, delegationDepth: 0 })
    const agent = { id, session: { id, header } }
    const register = (def, options) => {
      const key = id + ':' + def.name
      active.add(key)
      if (def.execute || def.handler) cached.push({ agent, def, options })
      return () => {
        trace.push(key)
        if (key === 'first:update_goal') throw fault
        active.delete(key)
      }
    }
    const views = { tools: { register }, commands: { register }, systemPrompt: { section: register } }
    agent.ctx = { key: agent, get: key => views[key] }
    agents.set(id, agent)
  }
  const ctx = { key: owner, agents: { get: id => agents.get(id), list: () => [...agents.values()] },
    sessions: { get: id => agents.get(id)?.session },
    agentPresets: { composedPreset: () => role }, on() {}, effect(fn) { release = fn() } }
  install(ctx, { scopeOf: c => c.key, scopeParentOf: () => owner }, services => {
    services.systemPrompt.section({ name: 'section' })
    for (const name of names) services.tools.register({ name, execute: () => 'allowed' })
  }, services => services.commands.register({ name: 'goal', handler: () => 'allowed' }))
  assert.equal(active.size, 10)
  for (const { agent, def, options } of cached) {
    if (def.execute) assert.equal(options.when({agent}), true)
    assert.equal(def.execute ? def.execute({}, {agent}) : def.handler({agent}), 'allowed')
  }
  let error
  try { await release() } catch (cause) { error = cause }
  const expected = ['first', 'second'].flatMap(id =>
    ['update_goal','get_goal','create_goal','section','goal'].map(name => id + ':' + name))
  assert.deepEqual(trace, expected)
  assert.deepEqual([...active], ['first:update_goal'])
  assert.ok(error instanceof AggregateError)
  assert.deepEqual(error.errors, [fault])
  for (const { agent, def, options } of cached) {
    if (def.execute) assert.equal(options.when({agent}), false)
    assert.throws(() => def.execute ? def.execute({}, {agent}) : def.handler({agent}), /bound deep-work root/)
  }
  await release()
  assert.deepEqual(trace, expected)
})

function asyncAdapterFixture() {
  const owner = {}, agents = new Map(), events = {}, active = new Set()
  let release
  const agent = { id: 'async-root', parent: owner, session: { id: 'async-root', header: Object.freeze({ id: 'async-root', version: 4, createdAt: 1, isSeeded: false, delegationDepth: 0 }) } }
  const register = (kind, name) => {
    active.add(kind + ':' + name)
    return async () => { active.delete(kind + ':' + name) }
  }
  const local = {
    preset: role,
    tools: { register: definition => register('tool', definition.name) },
    commands: { register: definition => register('command', definition.name) },
    systemPrompt: { getSectionOrder: () => 1, section: definition => register('prompt', definition.name) },
    sessionProjections: {
      register: definition => {
        active.add('projection:' + definition.key)
        const disposer = async () => { active.delete('projection:' + definition.key) }
        return Object.assign(disposer, {
          then: (resolve, reject) => Promise.resolve({ dispose: disposer }).then(resolve, reject),
        })
      },
    },
  }
  local.get = key => local[key]
  local.key = agent
  agent.ctx = local
  agents.set(agent.id, agent)
  const ctx = {
    key: owner,
    agents: { get: id => agents.get(id), list: () => [...agents.values()] },
    sessions: { get: id => agents.get(id)?.session },
    agentPresets: { composedPreset: context => context.preset },
    on: (name, handler) => {
      const previous = events[name]
      events[name] = previous ? (...args) => { previous(...args); return handler(...args) } : handler
    },
    effect: factory => { release = factory() },
  }
  const scope = { scopeOf: context => context.key, scopeParentOf: current => current.parent }
  return { ctx, scope, agent, events, active, release: () => release() }
}

test('async registration awaits projection and tool handles, then disposes all', async () => {
  const fixture = asyncAdapterFixture()
  await install(fixture.ctx, fixture.scope, async services => {
    await services.sessionProjections.register({ key: 'goal', stateVersion: 0 })
    services.tools.register({ name: 'create_goal', execute: () => 'ok' })
  }, services => services.commands.register({ name: 'goal', handler: () => 'ok' }))
  assert.deepEqual([...fixture.active].sort(), ['command:goal', 'projection:goal', 'tool:create_goal'])
  await fixture.release()
  assert.deepEqual([...fixture.active], [])
})

test('async registerTools rejection rolls back command, projection and tools', async () => {
  const fixture = asyncAdapterFixture()
  await assert.rejects(install(fixture.ctx, fixture.scope, async services => {
    await services.sessionProjections.register({ key: 'goal', stateVersion: 0 })
    services.tools.register({ name: 'create_goal', execute: () => 'ok' })
    throw new Error('injected async registration failure')
  }, services => services.commands.register({ name: 'goal', handler: () => 'ok' })), /injected async registration failure/)
  assert.deepEqual([...fixture.active], [])
})

test('agent disposal during pending async registration leaves no late handles', async () => {
  const fixture = asyncAdapterFixture()
  let unblock
  const pending = new Promise(resolve => { unblock = resolve })
  const installation = install(fixture.ctx, fixture.scope, async services => {
    await pending
    await services.sessionProjections.register({ key: 'goal', stateVersion: 0 })
    services.tools.register({ name: 'create_goal', execute: () => 'ok' })
  }, services => services.commands.register({ name: 'goal', handler: () => 'ok' }))
  fixture.events['agent/disposed']({ agent: fixture.agent })
  unblock()
  await installation
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...fixture.active], [])
})

test('reentrant tools/change during async binding reconciles once and keeps sync path', async () => {
  const fixture = asyncAdapterFixture()
  const originalRegister = fixture.agent.ctx.tools.register
  let notices = 0
  fixture.events['tools/change'] = () => { notices += 1 }
  fixture.agent.ctx.tools.register = definition => {
    const handle = originalRegister(definition)
    fixture.events['tools/change']?.()
    return handle
  }
  await install(fixture.ctx, fixture.scope, services => {
    services.tools.register({ name: 'create_goal', execute: () => 'ok' })
  }, services => services.commands.register({ name: 'goal', handler: () => 'ok' }))
  assert.equal(notices, 1)
  assert.ok(fixture.active.has('tool:create_goal'))
  await fixture.release()
})

test('installed registries: same-preset sibling scopes, goal handlers and automatic followup', {
  skip: !process.env.DSH_BIN && 'DSH_BIN absent; installed-runtime fixture not run',
}, async t => {
  const req = createRequire(process.env.DSH_BIN)
  const mod = name => req('@deepseek-ai/' + name)
  const scope = mod('dsh-scope')
  const host = new (mod('cordis').Context)()
  const handles = []
  const mount = async (ctx, module) => {
    const plugin = typeof module === 'function' ? module : module.default ?? (typeof module.apply === 'function'
      ? { name: module.name, inject: module.inject, Config: module.Config, apply: module.apply }
      : module)
    const fiber = ctx.plugin(plugin)
    handles.push(() => fiber.dispose())
    await fiber.inertia
  }
  t.after(async () => { for (const stop of handles.reverse()) await stop() })
  const yaml = mod('cordis-plugin-include').parseEntryYaml(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'))
  const declarations = yaml.flatMap(p => p.insert ?? [])
  const presets = declarations.filter(r => r.name === '@deepseek-ai/dsh-agent-preset')
  function flatten(rows) { return rows.flatMap(r => [r, ...(Array.isArray(r.config) ? flatten(r.config) : [])]) }
  const adapter = manifest.name + '/sisyphus-root-goal'
  for (const p of presets) {
    const rows = flatten(p.config.plugins)
    assert.equal(rows.filter(r => r.name === adapter).length, Number(p.config.id === role))
    for (const plugin of ['dsh-tool-goal', 'dsh-command-goal']) {
      assert.equal(rows.filter(r => r.name === '@deepseek-ai/' + plugin).length, Number(p.config.id === 'omo-fork-chs'))
    }
    for (const r of rows.filter(r => r.config?.toolName === 'subagent_sisyphus')) assert.equal(r.config.agentPreset, role)
  }
  assert.equal(declarations.filter(r => r.name === adapter).length, 0)
  for (const n of ['dsh-session-data-persisted', 'dsh-session-store', 'dsh-session-projection', 'dsh-agent', 'dsh-system-prompt',
    'dsh-tools', 'dsh-commands', 'dsh-goal', 'dsh-goal-round-driver']) {
    await mount(host, mod(n).default ?? mod(n))
  }
  await mount(host, mod('dsh-tool-registry-native'))
  const owner = {}, other = {}, preset = scope.createScope(host, owner)
  handles.push(() => preset.dispose())
  await mount(preset.ctx, mod('dsh-tool-registry-native'))
  // Only preset lookup, agent façade and the model turn producer are fixtures.
  // The store, event log, goal authority, tool/command layers and scheduler are installed DSH.
  host.provide('agentPresets', { composedPreset: c => scope.scopeParentOf(scope.scopeOf(c)) === owner ? role : 'omo-fork-chs' })
  await mount(preset.ctx, { inject: ['agentPresets', 'agents', 'sessions', 'goals', 'tools', 'commands', 'systemPrompt'],
    apply(ctx) { install(ctx, scope, mod('dsh-tool-goal').apply, mod('dsh-command-goal').apply) } })
  const atlasScope = scope.createScope(host, other)
  handles.push(() => atlasScope.dispose())
  await mount(atlasScope.ctx, mod('dsh-tool-registry-native'))
  await mount(atlasScope.ctx, mod('dsh-command-goal'))
  await mount(atlasScope.ctx, mod('dsh-tool-goal'))
  const queued = []
  async function make(id, parent, meta) {
    const data = await host.sessionData.create(id, meta)
    const session = host.sessions.prepare(data, { mode: 'create' })
    const detach = host.sessions.enter(session)
    handles.push(detach)
    host.sessions.announce(session)
    const a = { id, session, status: 'running', followup: msg => queued.push(msg),
      inbox: { nextStep: [], nextTurn: [], remove() {} } }
    const binding = scope.createScope(host, a, { parent })
    a.ctx = binding.ctx
    handles.push(() => binding.dispose(), host.agents.enter(a))
    await host.agents.announce(a, 'create')
    return a
  }
  const atlas = await make('fixture-atlas', other, { delegationDepth: 0 })
  const child = await make('fixture-delegate', owner, { origin: 'subagent', parentSession: atlas.id, delegationDepth: 1 })
  const root = await make('fixture-deepwork', owner, {})
  assert.ok(!Object.hasOwn(root.session.header, 'delegationDepth'))
  assert.ok(Object.isFrozen(root.session.header))
  assert.equal(host.sessions.get(root.id), root.session)
  const resolve = async agent => ({
    view: scope => new Map(host.tools.getAll(scope).map(definition => [definition.name, definition])),
    dispose() {},
  })
  const exec = async (a, tool, args) => {
    const step = await resolve(a)
    try {
      const def = host.tools.get(tool, a)
      if (!def) throw new Error('not admitted: ' + tool)
      return await host.agents.withInitiator(a, () => def.execute(args, { agent: a, deferContext() {} }))
    } finally { step.dispose() }
  }
  const admitted = await resolve(root)
  assert.deepEqual([...admitted.view(root).keys()].sort(), names)
  assert.equal(admitted.view(child).size, 0)
  admitted.dispose()
  const atlasSet = await resolve(atlas)
  assert.deepEqual([...atlasSet.view(atlas).keys()].sort(), names)
  atlasSet.dispose()
  assert.ok(host.commands.find(atlas, 'goal'))
  assert.ok(host.commands.find(root, 'goal'))
  assert.equal(host.commands.find(child, 'goal'), undefined)
  for (const name of names) {
    await assert.rejects(exec(child, name, {}), /not admitted/)
    assert.equal(host.tools.get(name, child), undefined)
  }
  assert.equal(host.goals.get(atlas), undefined)
  assert.equal(host.goals.get(child), undefined)
  assert.equal(queued.length, 0)
  const msg = mod('dsh-llm').createUserMessage({ content: 'isolated fixture', source: {kind:'user'} })
  function start(turn, message) {
    root.status = 'running'
    root.session.append('turn/start', {turn})
    root.session.append('user/message', message, {surfaceOp:'append'})
  }
  function end(turn) {
    root.session.append('turn/end', {turn, reason:{kind:'complete'}})
    root.status = 'idle'
    host.emit('agent/status', {agent:root, status:'idle'})
  }
  start(1, msg)
  const created = await exec(root, 'create_goal', {objective:'isolated fixture',max_goal_rounds:3})
  assert.equal(created.activation, 'armed')
  assert.equal((await exec(root,'get_goal',{})).goal.id, created.goal.id)
  const before = [host.goals.get(atlas), host.goals.get(child), host.goals.get(root), queued.length]
  for (const name of names) await assert.rejects(exec(child, name, {}), /not admitted/)
  assert.deepEqual([host.goals.get(atlas), host.goals.get(child), host.goals.get(root), queued.length], before)
  end(1)
  for (let i=0;i<50 && !queued.length;i++) await tick()
  assert.equal(queued.length, 1)
  assert.equal(queued[0].source.kind, 'goal')
  assert.equal(queued[0].source.goalId, created.goal.id)
  start(2, queued[0])
  const result = await exec(root, 'update_goal', {action:'complete',goal_id:created.goal.id,revision:created.goal.revision})
  assert.equal(result.goal.phase, 'complete')
  assert.equal(result.activation, 'disarmed')
  end(2)
  for(let i=0;i<10;i++) await tick()
  assert.equal(queued.length, 1)
  assert.equal(host.goals.get(atlas), undefined)
  assert.equal(host.goals.get(child), undefined)
  t.diagnostic(JSON.stringify({kind:'isolated-services-with-synthetic-agent',goalId:created.goal.id,
    rootTools:names,rootCommand:true,childCommand:false,childDenied:names,followups:queued.length,
    roundsStarted:result.goal.roundsStarted,phase:result.goal.phase,activation:result.activation}))
})
