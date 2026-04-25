/**
 * Locate + parse the active `DESIGN.md` for a canvakit workspace.
 *
 * Resolution order (highest priority first):
 *
 *   1. Workspace active pointer — `_design/active.txt` → `_design/<slug>.md`
 *   2. Workspace root DESIGN.md  — Stitch drop-in
 *   3. Template frontmatter hint — `design:` field, accepts:
 *        - `dk:<preset-id>`  → built-in designkit preset
 *        - `./x.md` / `/x.md` / any `.md` path → filesystem read
 *
 * Rationale: a workspace's explicit choice (a local DESIGN.md) represents
 * the *operator's* intent and wins. The template's `design:` hint is the
 * *author's* preference — useful when the template is rendered outside an
 * operator's workspace (CLI, gallery, playground) or as a fallback when
 * the workspace has no active theme.
 *
 * Contract: **never throw**. A missing pointer, a missing design file, an
 * unresolvable hint, or a validation failure all resolve to `null` — the
 * canvakit render pipeline keeps working for workspaces that don't use
 * designkit. One `console.warn` per distinct failure so the issue
 * surfaces in logs without flooding them.
 */

import { parseDesign, type DesignFrontmatter } from "@agstudio/design-kit"
import { getBuiltinPreset } from "@agstudio/design-kit/presets"
import { readText, type FilesystemLike } from "@canvakit/core"

const DESIGN_DIR = "_design"
const DESIGN_ACTIVE_FILE = `${DESIGN_DIR}/active.txt`
const DESIGN_ROOT_FILE = "DESIGN.md"

export async function loadActiveDesign(
  fs: FilesystemLike,
  /** Optional `frontmatter.design` from the rendering template. */
  hint?: string
): Promise<DesignFrontmatter | null> {
  // 1 + 2 — workspace-owned sources (operator intent).
  const fromWorkspace = await loadFromWorkspace(fs)
  if (fromWorkspace) return fromWorkspace

  // 3 — template-declared hint (author preference).
  if (hint) {
    const fromHint = await resolveHint(fs, hint)
    if (fromHint) return fromHint
  }

  return null
}

async function loadFromWorkspace(
  fs: FilesystemLike
): Promise<DesignFrontmatter | null> {
  try {
    // _design/active.txt → _design/<slug>.md
    if (await fs.exists(DESIGN_ACTIVE_FILE)) {
      const slug = (await readText(fs, DESIGN_ACTIVE_FILE)).trim()
      if (slug) {
        const designPath = `${DESIGN_DIR}/${slug}.md`
        if (await fs.exists(designPath)) {
          return parseDesign(await readText(fs, designPath)).tokens
        }
        console.warn(
          `[canvakit-designkit] Active design "${slug}" points at missing file ${designPath}. Falling back to root DESIGN.md.`
        )
      }
    }

    // Root DESIGN.md (Stitch drop-in).
    if (await fs.exists(DESIGN_ROOT_FILE)) {
      return parseDesign(await readText(fs, DESIGN_ROOT_FILE)).tokens
    }

    return null
  } catch (err) {
    console.warn(
      `[canvakit-designkit] Workspace design load failed: ${
        err instanceof Error ? err.message : String(err)
      }. Continuing without design tokens.`
    )
    return null
  }
}

/**
 * Resolve a `frontmatter.design` hint to a `DesignFrontmatter`. Accepts:
 *   - `dk:<id>`   — built-in designkit preset shipped with @agstudio/design-kit
 *   - `<path>.md` — filesystem path (absolute or relative)
 *   - any other shape — ignored with a warning
 */
async function resolveHint(
  fs: FilesystemLike,
  hint: string
): Promise<DesignFrontmatter | null> {
  try {
    if (hint.startsWith("dk:")) {
      const id = hint.slice(3)
      const preset = getBuiltinPreset(id)
      if (!preset) {
        console.warn(
          `[canvakit-designkit] Unknown designkit preset "${id}" — frontmatter hint "${hint}" ignored. Available: heritage, modern-minimal, bold-tech, atelier, neon-grid, classic.`
        )
        return null
      }
      return parseDesign(preset.source).tokens
    }

    if (/\.md$/i.test(hint) || hint.includes("/")) {
      const path = hint.replace(/^\/+/, "")
      if (!(await fs.exists(path))) {
        console.warn(
          `[canvakit-designkit] Template hint "${hint}" points at missing file ${path}.`
        )
        return null
      }
      return parseDesign(await readText(fs, path)).tokens
    }

    console.warn(
      `[canvakit-designkit] Unrecognised frontmatter design hint "${hint}". Expected "dk:<preset>" or a path ending in .md.`
    )
    return null
  } catch (err) {
    console.warn(
      `[canvakit-designkit] Hint "${hint}" failed to resolve: ${
        err instanceof Error ? err.message : String(err)
      }. Continuing without design tokens.`
    )
    return null
  }
}
