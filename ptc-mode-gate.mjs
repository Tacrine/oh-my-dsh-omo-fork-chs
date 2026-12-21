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
 */

export const name = 'ptc-mode-gate'

/** The root router needs tools and the PTC prompt sections live in the prompt service. */
export const inject = ['tools', 'systemPrompt']

/** The official program entry name; imported lazily from the host's runtime only at boot. */
const RUN_CODE_NAME = 'run_code'

/**
 * Exact official instruction for a PTC-only tool step. Copying this text is
 * deliberate: it must match `PtcToolRegistry.mountRoot()` without introducing a
 * second source of tool semantics.
 */
const PTC_ONLY_INSTRUCTION = `\`${RUN_CODE_NAME}\` is the only tool you can call directly — a tool call naming any other tool fails. Reach every tool the SDK declares below from inside the program.`

/** Remove each disposer, newest first. Disposers are expected not to throw. */
function disposeAll(disposers) {
  for (const disposer of disposers.reverse()) disposer?.()
}

/** Resident root router over the official native and PTC registries. */
export class PtcModeRouter {
  /**
   * @param nativeRegistry - official native backend, always required.
   * @param ptcRegistry - official PTC backend, optional when the host cannot provide it.
   */
  constructor(nativeRegistry, ptcRegistry = null) {
    if (!nativeRegistry) throw new Error('PtcModeRouter requires the official NativeToolRegistry')
    this.native = nativeRegistry
    this.ptc = ptcRegistry ?? null
    this.usePtc = false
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

  /** Include registrations in both backends; the disposer removes both inclusions. */
  include(registry) {
    const disposers = []
    if (typeof this.native.include === 'function') disposers.push(this.native.include(registry))
    if (this.ptc !== null && this.ptc !== this.native && typeof this.ptc.include === 'function') disposers.push(this.ptc.include(registry))
    return () => disposeAll(disposers)
  }

  /** Forward to the active backend. */
  get(name, scope) {
    return this.activeBackend.get(name, scope)
  }

  /** Forward to the active backend. */
  getAll(scope) {
    return this.activeBackend.getAll(scope)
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

    ctx.effect(() => ctx.systemPrompt.section({
      name: 'tools:ptc-only',
      order: ctx.systemPrompt.getSectionOrder('PTC_ONLY'),
      interpolate: false,
      text: ({ toolStep }) => router.usePtc && ptcRegistry?.declaredBy(toolStep) ? PTC_ONLY_INSTRUCTION : '',
    }))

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
        router.setPtc(Boolean(scoped.get?.('omoPtcMode')) && Boolean(scoped.get?.('ptcRuntime')) && router.ptc !== null)
        return () => router.setPtc(false)
      })
    }
  }

  return { name, inject, apply }
}

/** Production default gate used by the bundle patch. */
export const gate = createPtcModeGate()

/** Default Cordis entry for a preset row. */
export const apply = (ctx) => gate.apply(ctx)
