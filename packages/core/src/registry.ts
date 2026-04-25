/**
 * Tool registry — unified resolution for `kind: tool` references.
 *
 * Collapses Guilde's three pre-extraction APIs
 * (`registerIntegrationResolver`, `registerToolResolver`,
 * `registerBuiltinTools`) into one `registerTool(match, resolver)`
 * surface. The `match` string distinguishes the three previous shapes:
 *
 *   - flat id             — `"searchFlights"`
 *   - namespaced wildcard — `"stripe.*"` / `"notion.pages.*"`
 *   - MCP prefix          — `"mcp://myserver/*"`
 *
 * Resolution precedence (documented in the spec):
 *   1. exact flat id hit
 *   2. longest matching wildcard pattern
 *   3. MCP fallback if the ref begins with `mcp://`
 *
 * The registry is a module-level singleton on purpose — an app wiring
 * a resolver at boot must import the same module instance as the
 * canvakit render pipeline, or resolution silently misses. Enforced by
 * a registry-identity test in `tests/`.
 */

export interface ToolContext {
  /**
   * Optional scope for the caller (e.g. a guild id). Opaque to the
   * registry; passed through to the resolver so resolvers can scope
   * behaviour per caller without canvakit knowing what scope means.
   */
  scopeId?: string
  /** Free-form extras the host can pass through. */
  extra?: Record<string, unknown>
}

export type ToolResolver = (
  ref: string,
  params: Record<string, unknown> | undefined,
  ctx: ToolContext
) => Promise<unknown>

interface RegisteredEntry {
  kind: "flat" | "wildcard" | "mcp"
  /** Raw match string as registered. */
  match: string
  /** Prefix used for match tests (without the trailing `*`). */
  prefix: string
  resolver: ToolResolver
}

const entries: RegisteredEntry[] = []

/**
 * Register a resolver for tool refs matching `match`. Calling again
 * with the same `match` replaces the previous resolver (enables
 * re-registration during dev / hot reload).
 *
 *   registerTool("searchFlights", flightsHandler)
 *   registerTool("stripe.*", stripeHandler)
 *   registerTool("mcp://myserver/*", mcpProxy)
 */
export function registerTool(match: string, resolver: ToolResolver): void {
  const kind = classify(match)
  const prefix = kind === "flat" ? match : stripTrailingStar(match)
  const existing = entries.findIndex(e => e.match === match)
  const entry: RegisteredEntry = { kind, match, prefix, resolver }
  if (existing >= 0) {
    entries[existing] = entry
  } else {
    entries.push(entry)
  }
}

/** Remove a previously registered resolver. Returns true if removed. */
export function unregisterTool(match: string): boolean {
  const idx = entries.findIndex(e => e.match === match)
  if (idx < 0) return false
  entries.splice(idx, 1)
  return true
}

/** Clear every registration. Intended for test teardown only. */
export function _clearToolRegistry(): void {
  entries.length = 0
}

/** Inspect what's registered. Useful for validate/dry-run tooling. */
export function listRegisteredTools(): ReadonlyArray<{
  match: string
  kind: RegisteredEntry["kind"]
}> {
  return entries.map(({ match, kind }) => ({ match, kind }))
}

/**
 * Resolve a tool ref to its registered resolver. Returns `null` when
 * no match — caller decides whether that's an error or a missing
 * value. Precedence: flat exact > longest wildcard > mcp.
 */
export function resolveToolRef(ref: string): ToolResolver | null {
  // 1. Exact flat match.
  const flat = entries.find(e => e.kind === "flat" && e.match === ref)
  if (flat) return flat.resolver

  // 2. Longest wildcard match (namespace or mcp).
  let best: RegisteredEntry | null = null
  for (const entry of entries) {
    if (entry.kind === "flat") continue
    if (entry.kind === "mcp" && !ref.startsWith("mcp://")) continue
    if (ref.startsWith(entry.prefix)) {
      if (!best || entry.prefix.length > best.prefix.length) best = entry
    }
  }
  return best?.resolver ?? null
}

/**
 * Execute a registered tool. The common path for resolvers — returns
 * null when unregistered (so the caller's status reporter can surface
 * "missing tool: <ref>" cleanly) and propagates resolver errors.
 */
export async function invokeTool(
  ref: string,
  params: Record<string, unknown> | undefined,
  ctx: ToolContext
): Promise<unknown> {
  const resolver = resolveToolRef(ref)
  if (!resolver) return null
  return resolver(ref, params, ctx)
}

// ── Helpers ─────────────────────────────────────────────────────────

function classify(match: string): RegisteredEntry["kind"] {
  if (match.startsWith("mcp://")) return "mcp"
  if (match.endsWith("*")) return "wildcard"
  return "flat"
}

function stripTrailingStar(match: string): string {
  return match.endsWith("*") ? match.slice(0, -1) : match
}
