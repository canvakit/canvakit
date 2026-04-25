/**
 * @canvakit/designkit — optional designkit bridge for canvakit.
 *
 * Opt-in. Canvakit core has zero designkit dependency; this package
 * is the only seam. Wire it up at render time:
 *
 *   import { render } from "@canvakit/core"
 *   import { designkitExtension } from "@canvakit/designkit"
 *
 *   await render({
 *     template,
 *     filesystem,
 *     extensions: [designkitExtension()],
 *   })
 */

export { loadActiveDesign } from "./active-design.js"
export {
  designkitExtension,
  type DesignkitExtensionOptions,
} from "./context-extension.js"
