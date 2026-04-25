---
name: canvakit
description: Author Canvakit canvas templates — frontmatter-declared data sources bound to a Mustache body that renders HTML. Use when an operator needs to create, edit, or re-render a canvas in the guild workspace.
version: 0.1.0
tags:
  - canvas
  - canvakit
  - mustache
  - templates
  - design-md
categories:
  - development
  - design
featured: true
---

# Canvakit

Canvakit is Agentik's **template + data-source standard** for canvases. A
canvakit template is a single `*.canvakit.html` file with two parts:

1. **YAML frontmatter** — declares identity, data sources (`kind: tool`,
   `kind: file`, `kind: static`), and variables.
2. **Mustache body** — plain HTML with `{{placeholders}}` that resolve against
   the merged source data.

The runtime (`@canvakit/core`) fans the sources out in parallel, merges results
into the render context, and emits the body. Canvases live in
`canvases/*.canvakit.html` in the guild workspace; `canvases/_templates/*`
holds reusable ones.

## When to use this skill

- **Create a canvas**: drop a new `*.canvakit.html` file under
  `canvases/` with frontmatter + body.
- **Bind live data**: declare a `sources:` block so the canvas re-renders
  when an operator re-runs it (no re-authoring HTML on every turn).
- **Theme with designkit**: use `$design.tokens` / CSS variables from the
  active DESIGN.md (the runtime auto-attaches them via the
  `@canvakit/designkit` bridge).

## File layout

```
<name>.canvakit.html            ← canonical filename (double extension)
```

- Glob: `find . -name '*.canvakit.*'`
- Frontmatter `template: true` is a redundant safety check — tooling also
  resolves by filename.

## Frontmatter schema

```yaml
---
template: true           # required marker
name: q2-dashboard       # required, slug-safe
version: 0.1.0           # required, semver
description: Q2 MRR + cash runway
author: "@alex"          # optional
engine: mustache         # optional; default mustache

# ── Data sources (resolved in parallel) ──
sources:
  mrr:
    kind: tool
    tool: analytics.mrr_monthly
    input: { months: 12 }
  runway:
    kind: tool
    tool: finance.cash_runway
  seed:
    kind: static
    value: { currency: "USD" }

# ── Variables (typed inputs the caller passes at render time) ──
variables:
  period:
    type: string
    default: "last-30d"
---
```

### Source kinds

| kind    | purpose                                    | required fields           |
|---------|--------------------------------------------|---------------------------|
| `tool`  | call an MCP / Mastra tool, merge JSON      | `tool`, optional `input`  |
| `file`  | read a workspace file into context         | `path`                    |
| `static`| inline literal (good for defaults / mocks) | `value`                   |
| `query` | saved query — runtime-specific             | `query`                   |

A source resolves to the key under `sources:` — e.g. `{{mrr.current}}`
means "read `current` from the `mrr` source result".

## Body (Mustache)

Standard Mustache semantics — no custom helpers in v1.

```html
<!-- q2-dashboard.canvakit.html body -->
<article class="dk-component-card">
  <h1>MRR ({{seed.currency}}) — {{period}}</h1>
  <p class="metric">{{mrr.current}}</p>
  <ul>
    {{#mrr.months}}
      <li>{{month}}: {{value}}</li>
    {{/mrr.months}}
  </ul>
  <footer>Runway: {{runway.months}} months</footer>
</article>
```

### `$design` — designkit tokens

When the guild has an active DESIGN.md, the runtime attaches `$design`:

- `{{$design.colors.accent}}`
- `{{$design.typography.h1.family}}`
- `{{$design.spacing.lg}}`

Plus CSS custom properties (`var(--color-accent)` etc.) — prefer those
in `style="…"` attributes so the canvas re-themes when the kit changes
without a re-render.

## Creating a canvas end-to-end

1. **Pick a slug + version.** E.g. `mrr-dashboard` / `0.1.0`.
2. **Write frontmatter.** List every tool you'll call as a source. Missing
   declarations won't resolve — the body silently renders empty.
3. **Draft the body** using `{{source.key}}` references. Use designkit
   classes (`dk-section`, `dk-card`) to inherit the active theme.
4. **Save** under `canvases/<slug>.canvakit.html`. The guild's canvases
   page picks it up automatically.
5. **Render** via the "Canvas" page or the `POST
   /guilds/{id}/canvases/{slug}/render` API. Re-render on demand — the
   body never changes, only the resolved sources do.

## Anti-patterns

- ❌ Hard-coded data in the body. Use a source (even `static`) so agents
  can replace the values later.
- ❌ Emitting the whole HTML in a chat turn. Use a canvas + template so
  updates are cheap.
- ❌ Skipping `template: true`. Tooling rejects the file.
- ❌ Using `{{!comments}}` for structure — Mustache comments are removed
  at render time; documentation goes in `description`.

## Designkit integration

`@canvakit/designkit` is loaded automatically by the Guilde canvas
service. It injects:

- `$design` context with the active kit's parsed tokens
- `:root { --color-* ... }` so inline `style=""` references work

Authors don't import anything — just reference `$design.*` or CSS vars
and it flows.

## Companion standards

- **DESIGN.md** — style tokens (colors, typography, spacing). Canvakit
  consumes them via the designkit bridge.
- **MCP** — data sources often resolve to MCP tools. Any installed
  connector/MCP server becomes callable from a canvas.

## Reference

- Package: `@canvakit/core`
- Spec: `packages/canvakit/core/CANVAKIT.md` (authoritative)
- Designkit bridge: `@canvakit/designkit`
- Examples in-repo: `apps/canvakit/web/templates/*.canvakit.html`
