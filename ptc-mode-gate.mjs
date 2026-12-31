/**
 * PTC mode preset gate.
 *
 * This module installs one resident root tool registry for the preset scope.
 * It never disposes, replaces, or unloads that root. Instead it routes
 * `get/getAll/register/include` to an official native backend by default and to
 * an official PTC backend while the `omoPtcMode` service is present. The two
 * backends are provided by `@deepseek-ai/dsh-tool-registry-native` and
 * `@deepseek-ai/dsh-tool-registry-ptc`; this module does not reimplement tool
 * semantics.
 *
 * Tool-gate policy and raw inventory travel between the two bundle modules
 * through module-level WeakMaps keyed by the Agent object. No Cordis service is
 * registered for this handoff, so the preset composition stays unchanged.
 */

export const name = 'ptc-mode-gate'

/** The root router needs tools and the PTC prompt sections live in the prompt service. */
export const inject = ['tools', 'systemPrompt']

/** The official program entry name. */
const RUN_CODE_NAME = 'run_code'

/** Public tool-name prefix of one MCP server. */
const MCP_PREFIX = 'mcp__'

/** Per-agent MCP authorization records registered by tool-gate. */
const agentPolicies = new WeakMap()

/** Per-agent raw tool inventories recorded by the router for tool-gate. */
const agentInventories = new WeakMap()

/** Whether a value can key a WeakMap. */
function isKey(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function')
}

/**
 * Register an agent's MCP policy record. Passing a nullish record clears it.
 * @param agent - the Agent object acting as the key.
 * @param record - object exposing `allows(toolName)`, or nullish to clear.
 */
export function setAgentMcpPolicy(agent, record) {
  if (!isKey(agent)) return
  if (record === undefined || record === null) {
    agentPolicies.delete(agent)
    return
  }
  agentPolicies.set(agent, record)
}

/** Remove one agent's MCP policy record. */
export function clearAgentMcpPolicy(agent) {
  if (isKey(agent)) agentPolicies.delete(agent)
}

/**
 * Whether a tool name is allowed for one agent.
 *
 * Non-MCP names are always allowed. An MCP name is allowed only when the agent
 * has a registered policy record whose `allows` returns exactly `true`; a
 * missing record, a throw, or any other return value is denied (fail closed).
 *
 * @param agent - the viewing Agent object.
 * @param toolName - public tool name.
 * @returns whether the tool may be called or bound.
 */
export function isMcpToolAllowed(agent, toolName) {
  if (typeof toolName !== 'string' || !toolName.startsWith(MCP_PREFIX)) return true
  if (!isKey(agent)) return false
  const record = agentPolicies.get(agent)
  if (record === undefined) return false
  try {
    return typeof record.allows === 'function' && record.allows(toolName) === true
  } catch {
    return false
  }
}

/**
 * Record one agent's raw tool-name inventory. An empty list never replaces a
 * previously recorded inventory.
 * @param agent - the viewing Agent object.
 * @param names - raw tool names.
 */
export function setAgentMcpInventory(agent, names) {
  if (!isKey(agent) || !Array.isArray(names) || names.length === 0) return
  agentInventories.set(agent, names.slice())
}

/**
 * Read one agent's raw inventory recorded by the router.
 * @param agent - the viewing Agent object.
 * @returns a copy of the recorded names, or undefined when none was recorded.
 */
export function getAgentMcpInventory(agent) {
  if (!isKey(agent)) return undefined
  const names = agentInventories.get(agent)
  return names === undefined ? undefined : names.slice()
}

/** Remove one agent's recorded raw inventory. */
export function clearAgentMcpInventory(agent) {
  if (isKey(agent)) agentInventories.delete(agent)
}

/** Remove each disposer, newest first. Disposers are expected not to throw. */
function disposeAll(disposers) {
  for (const disposer of disposers.reverse()) disposer?.()
}

/** Resident root router over the official native and PTC registries. */
export class PtcModeRouter {
  /**
   * @param nativeRegistry - official native backend, always required.
   * @param ptcRegistry - official PTC backend, optional when the host cannot provide it.
   * @param bindingFilter - optional extra PTC binding filter; defaults to the shared MCP policy.
   */
  constructor(nativeRegistry, ptcRegistry = null, bindingFilter = null) {
    if (!nativeRegistry) throw new Error('PtcModeRouter requires the official NativeToolRegistry')
    this.native = nativeRegistry
    this.ptc = ptcRegistry ?? null
    this.usePtc = false
    this.rawSources = []
    this.defaultBindingFilter = (definition, scope) => isMcpToolAllowed(scope, definition?.name)
    this.bindingFilter = typeof bindingFilter === 'function' ? bindingFilter : this.defaultBindingFilter
  }

  /** Switch the active backend without changing the root selection. */
  setPtc(enabled) {
    this.usePtc = enabled === true && this.ptc !== null
    return this.usePtc
  }

  /** The active backend for `get/getAll`; the native backend is always valid. */
  get activeBackend() {
    return this.usePtc && this.ptc !== null ? this.ptc : this.native
  }

  /** Register on both backends so a later switch sees the tool without a new registration. */
  register(tool) {
    const disposers = []
    if (typeof this.native.register === 'function') disposers.push(this.native.register(tool))
    if (this.ptc !== null && this.ptc !== this.native && typeof this.ptc.register === 'function') disposers.push(this.ptc.register(tool))
    return () => disposeAll(disposers)
  }

  /**
   * Include registrations in both backends; the native backend receives the raw
   * source while the PTC backend receives a view filtered per viewing scope.
   * @param registry - live source of tool definitions.
   * @returns the disposer removing both inclusions and the raw inventory source.
   */
  include(registry) {
    const disposers = []
    try {
      if (typeof this.native.include === 'function') disposers.push(this.native.include(registry))
      if (this.ptc !== null && this.ptc !== this.native && typeof this.ptc.include === 'function') {
        const router = this
        const filtered = {
          get(name, scope) {
            const definition = registry.get(name, scope)
            return definition !== undefined && router.bindingAllowed(definition, scope) ? definition : undefined
          },
          getAll(scope) {
            return registry.getAll(scope).filter((definition) => router.bindingAllowed(definition, scope))
          },
        }
        disposers.push(this.ptc.include(filtered))
      }
    } catch (error) {
      disposeAll(disposers)
      throw error
    }
    this.rawSources.push(registry)
    let active = true
    return () => {
      if (!active) return
      active = false
      const index = this.rawSources.lastIndexOf(registry)
      if (index >= 0) this.rawSources.splice(index, 1)
      disposeAll(disposers)
    }
  }

  /** Forward to the active backend. */
  get(name, scope) {
    return this.activeBackend.get(name, scope)
  }

  /**
   * Collect the unfiltered inventory this scope can reach: the native backend,
   * every raw included source, and the PTC backend's own bindings. The result
   * is deduplicated by name and recorded for tool-gate.
   * @param scope - the viewing Agent or preset.
   * @returns deduplicated raw definitions.
   */
  inventory(scope) {
    const definitions = new Map()
    const add = (definition) => {
      if (definition !== undefined && typeof definition.name === 'string') definitions.set(definition.name, definition)
    }
    if (typeof this.native.getAll === 'function') {
      for (const definition of this.native.getAll(scope)) add(definition)
    }
    for (const source of this.rawSources) {
      if (typeof source.getAll !== 'function') continue
      for (const definition of source.getAll(scope)) add(definition)
    }
    if (this.ptc !== null && typeof this.ptc.bindings === 'function') {
      for (const definition of this.ptc.bindings(scope)) add(definition)
    }
    const list = [...definitions.values()]
    if (list.length > 0) setAgentMcpInventory(scope, [...definitions.keys()])
    return list
  }

  /** Record the raw inventory for this scope, then forward to the active backend. */
  getAll(scope) {
    try {
      this.inventory(scope)
    } catch {
      // Inventory recording must not break the active backend's own listing.
    }
    return this.activeBackend.getAll(scope)
  }

  /**
   * Install an extra PTC binding filter.
   * @param filter - called as `filter(definition, scope)`; only `true` permits a tool.
   * @returns a disposer restoring the previous filter.
   */
  setBindingFilter(filter) {
    const previous = this.bindingFilter
    this.bindingFilter = typeof filter === 'function' ? filter : this.defaultBindingFilter
    return () => {
      this.bindingFilter = previous
    }
  }

  /**
   * Whether one definition a PTC program could call is permitted for its scope.
   * The shared MCP policy is always consulted first; the extra filter can only
   * narrow it. A throw or a non-true return refuses the binding.
   * @param definition - tool definition offered by a backend or raw source.
   * @param scope - viewing Agent or preset.
   * @returns whether the binding may be visible in programs.
   */
  bindingAllowed(definition, scope) {
    try {
      if (isMcpToolAllowed(scope, definition?.name) !== true) return false
      return this.bindingFilter(definition, scope) === true
    } catch {
      return false
    }
  }
}

/**
 * Best-effort logger for host setup failures. A minimal host may not have one;
 * failures never block the native fallback.
 */
function warn(ctx, message) {
  try {
    ctx.logger?.warn?.(message)
  } catch {
    // No logger available; the native backend remains active.
  }
}

/** Load the official registry classes only when this plugin activates. */
async function loadRegistryModules() {
  const [nativeModule, ptcModule] = await Promise.all([
    import('@deepseek-ai/dsh-tool-registry-native'),
    import('@deepseek-ai/dsh-tool-registry-ptc'),
  ])
  return { NativeToolRegistry: nativeModule.NativeToolRegistry, PtcToolRegistry: ptcModule.PtcToolRegistry }
}

/**
 * Create the gate. Tests may inject a module loader; production uses the host's
 * official registry packages.
 * @param options - optional module loader override for unit tests.
 */
export function createPtcModeGate({ loadModules = loadRegistryModules } = {}) {
  /**
   * Activate the resident root and PTC prompt sections.
   * @param ctx - preset-scope Cordis context.
   */
  async function apply(ctx) {
    const modules = await loadModules()
    const nativeRegistry = new modules.NativeToolRegistry()

    let ptcRegistry = null
    const runtime = ctx.get?.('ptcRuntime')
    if (runtime !== undefined) {
      try {
        ptcRegistry = new modules.PtcToolRegistry(ctx, { name: RUN_CODE_NAME, host: 'bound' })
      } catch (error) {
        warn(ctx, `ptc-mode-gate: PTC backend unavailable, keeping the native root: ${error?.message ?? error}`)
        ptcRegistry = null
      }
    } else {
      warn(ctx, 'ptc-mode-gate: ptcRuntime unavailable, keeping the native root')
    }

    const router = new PtcModeRouter(nativeRegistry, ptcRegistry)

    // One root selection for the preset's lifetime. The router object never leaves
    // this scope; only its active backend switches synchronously.
    ctx.tools.setRoot(router)

    // Only the public SDK renderer is used. The host keeps its PTC-only wording
    // private, so this gate neither copies that text nor registers its name.
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'tools:sdk',
      order: ctx.systemPrompt.getSectionOrder('TOOLS_SDK'),
      interpolate: false,
      text: ({ toolStep }) => router.usePtc && toolStep !== undefined && ptcRegistry?.declaredBy(toolStep) ? ptcRegistry.renderSdk(toolStep) : '',
    }))

    const canUsePtc = () => router.setPtc(Boolean(ctx.get?.('omoPtcMode')) && Boolean(ctx.get?.('ptcRuntime')) && router.ptc !== null)
    canUsePtc()

    if (typeof ctx.inject === 'function') {
      ctx.inject(['omoPtcMode'], (scoped) => {
        scoped.effect(() => {
          router.setPtc(Boolean(scoped.get?.('omoPtcMode')) && Boolean(scoped.get?.('ptcRuntime')) && router.ptc !== null)
          return () => router.setPtc(false)
        })
      })
    }
  }

  return { name, inject, apply }
}

/** Production default gate used by the bundle patch. */
export const gate = createPtcModeGate()

/** Default Cordis entry for a preset row. */
export const apply = (ctx) => gate.apply(ctx)
