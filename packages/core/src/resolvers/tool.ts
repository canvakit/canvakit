/**
 * `kind: tool` resolver — dispatches via the unified tool registry.
 *
 * Raw tool outputs pass straight through to the template context.
 * Shape is the tool's contract; canvakit doesn't reshape.
 */

import { invokeTool, type ToolContext } from "../registry.js"
import type { ToolSource } from "../spec.js"

export async function resolveTool(
  source: ToolSource,
  ctx: ToolContext
): Promise<unknown> {
  return invokeTool(source.ref, source.params, ctx)
}
