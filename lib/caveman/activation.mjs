/** Activate the catalogued skill only in the mounting scope. */
export { registerActivation as apply } from '../../caveman-autoload.mjs'
export const name = 'caveman-activation'
export const inject = ['systemPrompt', 'skills']
