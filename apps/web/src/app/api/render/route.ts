/**
 * POST /api/render
 *
 * Body: {
 *   template: string,
 *   context?: Record<string, unknown>,
 *   variables?: Record<string, unknown>,
 *   design?: string,    // designkit preset id ("heritage" | "modern-minimal" | …)
 * }
 *
 * Runs the canvakit pipeline server-side against an in-memory
 * filesystem + tool fixtures from `context` (each top-level key maps
 * to a flat-id tool resolver returning that value). When `design` is
 * set, seeds the in-memory fs with the chosen preset's `DESIGN.md` +
 * wires the `@canvakit/designkit` extension so `$design` +
 * `:root` CSS vars flow into the render.
 */

import { NextResponse, type NextRequest } from "next/server"
import {
  _clearToolRegistry,
  registerTool,
  render,
  type FilesystemEntry,
  type FilesystemLike,
} from "@canvakit/core"
import { designkitExtension } from "@canvakit/designkit"
import { getBuiltinPreset } from "@agstudio/design-kit/presets"

export async function POST(req: NextRequest) {
  let payload: {
    template?: string
    context?: Record<string, unknown>
    variables?: Record<string, unknown>
    design?: string
    /**
     * Additional filesystem contents seeded into the in-memory FS —
     * used by the playground to ship every gallery template (so
     * `imports` in composed templates resolve) plus demo data files
     * referenced by `kind: file` / `kind: query` sources.
     */
    files?: Record<string, string>
  }
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 })
  }
  if (typeof payload.template !== "string") {
    return NextResponse.json(
      { error: "missing `template` (string)" },
      { status: 400 }
    )
  }

  // Build an in-memory filesystem. Seeded with:
  //   - the chosen designkit preset's `DESIGN.md` (if any)
  //   - every gallery template path supplied by the server so imports
  //     + file/query sources resolve against real content
  const files: Record<string, string> = {}
  if (payload.design) {
    const preset = getBuiltinPreset(payload.design)
    if (preset) files["DESIGN.md"] = preset.source
  }
  if (payload.files && typeof payload.files === "object") {
    for (const [p, content] of Object.entries(payload.files)) {
      if (typeof content === "string") {
        files[p.replace(/^\/+/, "")] = content
      }
    }
  }

  const filesystem: FilesystemLike = {
    async readFile(p) {
      const key = p.replace(/^\/+/, "")
      if (key in files) return files[key]!
      throw new Error(`playground filesystem: ${key} not seeded.`)
    },
    async writeFile() {
      /* no-op */
    },
    async exists(p) {
      return p.replace(/^\/+/, "") in files
    },
    async readdir(p): Promise<FilesystemEntry[]> {
      const root = p.replace(/^\/+/, "")
      const prefix = root === "" ? "" : `${root}/`
      return Object.keys(files)
        .filter(key => key.startsWith(prefix))
        .map(key => ({
          name: key.slice(prefix.length),
          type: "file" as const,
        }))
    },
  }

  _clearToolRegistry()
  if (payload.context && typeof payload.context === "object") {
    for (const [ref, value] of Object.entries(payload.context)) {
      registerTool(ref, async () => value)
    }
  }

  try {
    const result = await render({
      template: payload.template,
      filesystem,
      variables: payload.variables,
      // Always wire the designkit extension — it resolves in this order:
      //   1. Workspace DESIGN.md (seeded above when the theme dropdown is set)
      //   2. Template frontmatter `design:` hint (dk:<id> or path)
      //   3. Otherwise no-op ($design = null, no CSS injected)
      // Cheap when nothing resolves; lets templates that declare their
      // preferred theme render themed even when the dropdown is "none".
      extensions: [designkitExtension()],
    })
    return NextResponse.json({
      body: result.body,
      statuses: result.statuses,
      meta: result.meta,
      warnings: result.warnings,
    })
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    )
  } finally {
    _clearToolRegistry()
  }
}
