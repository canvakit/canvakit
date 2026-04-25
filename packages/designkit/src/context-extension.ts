/**
 * `designkitExtension` — plug into canvakit's `render({ extensions })`.
 *
 * Contributes two things to a render:
 *   1. `$design` context root — flattened design tokens so templates
 *      can reference `{{$design.colors.primary}}` or conditional
 *      `{{#$design}}…{{/$design}}`. `null` when no design is active.
 *   2. Body transformer — appends a `<style data-design-kit="root">`
 *      block with the emitted `toCssVars` output. The transform runs
 *      AFTER the engine renders the body; the block ends up at the end
 *      of the document so it wins the cascade over any earlier `:root`
 *      declaration. Templates that want to override should emit their
 *      own `:root` inside the body as the *last* `<style>` block, or
 *      use `var(--foo, fallback)` for per-property overrides.
 *
 * Design source priority (see `loadActiveDesign`):
 *   1. Workspace `_design/active.txt` → `_design/<slug>.md`
 *   2. Workspace root `DESIGN.md`
 *   3. Template frontmatter `design:` hint (`dk:<preset>` or `<path>.md`)
 *
 * Both pieces are skipped cleanly when no design is found — the
 * extension adds `$design: null` to the context (so
 * `{{#$design}}…{{/$design}}` sections render empty) and returns the
 * body unchanged.
 */

import { toCssVars } from "@agstudio/design-kit"
import type { ContextExtension } from "@canvakit/core"
import { loadActiveDesign } from "./active-design.js"

export interface DesignkitExtensionOptions {
  /** Skip the `<style>` append — useful when the caller already emits
   *  the CSS vars in a parent shell. */
  skipStylePrepend?: boolean
}

export function designkitExtension(
  options: DesignkitExtensionOptions = {}
): ContextExtension {
  return async ({ filesystem, frontmatter }) => {
    const hint =
      typeof frontmatter.design === "string" ? frontmatter.design : undefined
    const tokens = await loadActiveDesign(filesystem, hint)
    if (!tokens) {
      return { contextAdditions: { $design: null } }
    }
    if (options.skipStylePrepend) {
      return { contextAdditions: { $design: tokens } }
    }
    let css: string
    try {
      css = toCssVars(tokens)
    } catch (err) {
      console.warn(
        `[canvakit-designkit] Failed to emit CSS vars: ${
          err instanceof Error ? err.message : String(err)
        }`
      )
      return { contextAdditions: { $design: tokens } }
    }
    const styleBlock = `<style data-design-kit="root">\n${css}\n</style>`
    return {
      contextAdditions: { $design: tokens },
      // Append after the body so the injected :root beats any earlier
      // :root declaration inside the template by CSS cascade order.
      transformBody: body => `${body}\n${styleBlock}`,
    }
  }
}
