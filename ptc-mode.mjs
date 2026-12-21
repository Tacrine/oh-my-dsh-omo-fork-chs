/**
 * PTC mode controller row.
 *
 * Presence of this row (its Host Plugin Manager enable state) publishes the
 * `omoPtcMode` service. Preset gates consume that service; this module keeps no
 * configuration, state file, environment override, or execution-mode setting.
 */

export const name = 'ptc-mode'

/** No host service is needed merely to publish the mode signal. */
export const inject = []

/**
 * Publish the mode service for this plugin's lifetime.
 * @param ctx - Cordis plugin context.
 */
export function apply(ctx) {
  ctx.provide('omoPtcMode', Object.freeze({ version: 1 }))
}
