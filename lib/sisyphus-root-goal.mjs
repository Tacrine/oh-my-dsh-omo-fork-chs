/**
 * A preset is shared by roots and delegates. Install the official goal surfaces
 * on the exact live root agent instead of granting them to that standing preset.
 * The host still owns goal persistence, continuation and action authority.
 */
export const name = 'sisyphus-root-goal'
export const inject = ['agents', 'sessions', 'agentPresets', 'tools', 'commands', 'systemPrompt', 'goals', 'sessionProjections']

export async function apply(ctx) {
  const [scope, tools, command] = await Promise.all([
    import('@deepseek-ai/dsh-scope'),
    import('@deepseek-ai/dsh-tool-goal'),
    import('@deepseek-ai/dsh-command-goal'),
  ])
  await install(ctx, scope, tools.apply, command.apply)
}

export function install(ctx, { scopeOf, scopeParentOf }, registerTools, registerCommand) {
  const owner = scopeOf(ctx)
  if (!owner) throw new Error('sisyphus-root-goal requires a preset scope')
  const bindings = new Map()
  const disposing = new WeakSet()
  let closed = false
  let busy = false
  let reconcileAgain = false

  function eligible(agent) {
    const h = agent?.session?.header
    // SessionStore omits delegationDepth for some roots. Interpret absence
    // only on the immutable header of the exact registered session and agent.
    return !closed && !disposing.has(agent) && h != null && Object.isFrozen(h) &&
      ctx.sessions.get(agent.id) === agent.session && agent.session.id === agent.id &&
      Number.isSafeInteger(h.version) && h.version > 0 &&
      Number.isSafeInteger(h.createdAt) && h.createdAt >= 0 && typeof h.isSeeded === 'boolean' &&
      (h.delegationDepth === 0 || !('delegationDepth' in h)) &&
      h.origin === undefined && h.parentSession === undefined &&
      typeof agent.id === 'string' && h.id === agent.id &&
      ctx.agents.get(agent.id) === agent && scopeOf(agent.ctx) === agent &&
      scopeParentOf(agent) === owner && ctx.agentPresets.composedPreset(agent.ctx) === 'omo-sisyphus'
  }

  function aggregate(errors, message) {
    if (errors.length) throw new AggregateError(errors, message)
  }

  function disposeRegistration(registration) {
    if (typeof registration === 'function') return registration()
    if (registration && typeof registration.dispose === 'function') return registration.dispose()
    return undefined
  }

  function trackedRegistration(registration, handles, state) {
    let released = false
    const dispose = () => {
      if (released) return undefined
      released = true
      return disposeRegistration(registration)
    }
    if (state?.disposed) {
      const pending = dispose()
      if (pending && typeof pending.catch === 'function') pending.catch(error => ctx.logger?.error?.(error))
      return registration
    }
    handles.push(dispose)
    return registration
  }

  // Registration can return a disposer, a Promise, or the official thenable
  // disposer. Keep each form in one handle so rollback has one idempotent path.
  function unbindAll(agents) {
    const errors = []
    const pending = []
    for (const agent of agents) {
      const state = bindings.get(agent)
      if (!state) continue
      bindings.delete(agent)
      state.disposed = true
      for (const dispose of state.handles.reverse()) {
        try {
          const result = dispose()
          if (result && typeof result.then === 'function') pending.push(Promise.resolve(result).catch(error => { errors.push(error) }))
        } catch (error) { errors.push(error) }
      }
    }
    if (!pending.length) {
      aggregate(errors, 'root goal registration cleanup failed')
      return undefined
    }
    return Promise.all(pending).then(() => aggregate(errors, 'root goal registration cleanup failed'))
  }

  function bind(agent) {
    // The preset declares these dependencies; take the service views tagged
    // with the agent, not the preset or the unscoped host.
    const local = Object.fromEntries(
      ['agents', 'goals', 'tools', 'commands', 'systemPrompt', 'sessionProjections'].map(key => [key, agent.ctx.get(key)]),
    )
    const state = { handles: [], disposed: false }
    bindings.set(agent, state)
    const authorized = caller => caller === agent && eligible(agent) && bindings.get(agent) === state && !state.disposed
    // Guard native callbacks as well as the published list. A retained callback
    // must not survive a blank-session rebind or run against another agent.
    function requireOwner(caller) {
      if (!authorized(caller)) throw new Error('goal requires the bound deep-work root')
    }
    const services = {
      agents: local.agents, goals: local.goals,
      systemPrompt: {
        getSectionOrder: key => local.systemPrompt.getSectionOrder(key),
         section: section => trackedRegistration(local.systemPrompt.section(section), state.handles, state),
       },
       tools: {
          register: (tool, options = {}) => trackedRegistration(local.tools.register({
          ...tool,
          execute(args, exec) {
            requireOwner(exec?.agent)
            return tool.execute(args, exec)
          },
          }, { ...options, when: input => authorized(input.agent) && (options.when?.(input) ?? true) }), state.handles, state),
       },
       commands: {
          register: cmd => trackedRegistration(local.commands.register({
          ...cmd,
          handler(invocation) {
            requireOwner(invocation?.agent)
            return cmd.handler(invocation)
          },
          }), state.handles, state),
       },
     }
    if (local.sessionProjections?.register) {
      services.sessionProjections = {
        ...local.sessionProjections,
        register: definition => trackedRegistration(local.sessionProjections.register(definition), state.handles, state),
      }
    }
    const rollback = error => {
      const cleanup = unbindAll([agent])
      if (cleanup && typeof cleanup.then === 'function') {
        return cleanup.then(() => { throw error }, cause => { throw new AggregateError([error, cause], 'root goal registration and rollback failed') })
      }
      throw error
    }
    try { registerCommand(services) } catch (error) { return rollback(error) }
    let registered
    try { registered = registerTools(services, {}) } catch (error) { return rollback(error) }
    if (registered && typeof registered.then === 'function') {
      return Promise.resolve(registered).then(() => {
        if (!eligible(agent) || bindings.get(agent) !== state) {
          const cleanup = unbindAll([agent])
          if (cleanup && typeof cleanup.then === 'function') return cleanup.then(() => undefined)
        }
        return undefined
      }, error => rollback(error))
    }
    return undefined
  }

  function reconcile() {
    // Register/unregister can emit tools/change synchronously or asynchronously.
    if (closed) return undefined
    if (busy) {
      reconcileAgain = true
      return undefined
    }
    busy = true
    const pending = []
    try {
      const revoked = unbindAll([...bindings.keys()].filter(agent => !eligible(agent)))
      if (revoked && typeof revoked.then === 'function') pending.push(revoked)
      for (const agent of ctx.agents.list()) if (eligible(agent) && !bindings.has(agent)) {
        const result = bind(agent)
        if (result && typeof result.then === 'function') pending.push(result)
      }
    } catch (error) {
      busy = false
      throw error
    }
    if (!pending.length) {
      busy = false
      if (reconcileAgain) { reconcileAgain = false; return reconcile() }
      return undefined
    }
    return Promise.all(pending).finally(() => {
      busy = false
      if (reconcileAgain) { reconcileAgain = false; return reconcile() }
    })
  }

  function observeReconcile() {
    const pending = reconcile()
    if (pending && typeof pending.catch === 'function') pending.catch(error => ctx.logger?.error?.(error))
    return pending
  }

  ctx.effect(() => () => {
    closed = true
    return unbindAll([...bindings.keys()])
  }, 'sisyphus-root-goal: release only owned bindings')
  ctx.on('agent/created', observeReconcile)
  ctx.on('agent/disposed', ({ agent }) => {
    disposing.add(agent)
    const pending = unbindAll([agent])
    if (pending && typeof pending.catch === 'function') pending.catch(error => ctx.logger?.error?.(error))
  })
  ctx.on('tools/change', observeReconcile)
  return reconcile()
}
