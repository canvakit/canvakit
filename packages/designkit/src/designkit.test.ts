import { afterEach, describe, expect, it } from "vitest"
import {
  _clearToolRegistry,
  render,
  type FilesystemEntry,
  type FilesystemLike,
} from "@canvakit/core"
import { designkitExtension, loadActiveDesign } from "./index.js"

afterEach(() => _clearToolRegistry())

function memoryFs(files: Record<string, string>): FilesystemLike {
  const has = (p: string) =>
    Object.prototype.hasOwnProperty.call(files, p.replace(/^\/+/, ""))
  const normalize = (p: string) => p.replace(/^\/+/, "")
  return {
    async readFile(path) {
      const key = normalize(path)
      if (!has(path)) throw new Error(`ENOENT: ${key}`)
      return files[key]!
    },
    async exists(path) {
      return has(path)
    },
    async writeFile() {},
    async readdir(path): Promise<FilesystemEntry[]> {
      const root = normalize(path)
      const prefix = root === "" ? "" : `${root}/`
      return Object.keys(files)
        .filter(p => p.startsWith(prefix))
        .map(p => ({ name: p.slice(prefix.length), type: "file" as const }))
    },
  }
}

const MINIMAL_DESIGN = `---
name: Test
version: alpha
colors:
  primary: "#111111"
  accent: "#a7f070"
typography:
  h1:
    fontFamily: Inter
    fontSize: 48px
    fontWeight: 700
---
# Test brand
`

describe("loadActiveDesign — workspace resolution", () => {
  it("follows _design/active.txt pointer to _design/<slug>.md", async () => {
    const fs = memoryFs({
      "_design/active.txt": "brand",
      "_design/brand.md": MINIMAL_DESIGN,
    })
    const tokens = await loadActiveDesign(fs)
    expect(tokens?.colors?.primary).toBe("#111111")
    expect(tokens?.typography?.h1?.fontFamily).toBe("Inter")
  })

  it("falls back to root DESIGN.md when no active pointer", async () => {
    const fs = memoryFs({ "DESIGN.md": MINIMAL_DESIGN })
    const tokens = await loadActiveDesign(fs)
    expect(tokens?.colors?.accent).toBe("#a7f070")
  })

  it("returns null when workspace has no design AND no hint", async () => {
    const fs = memoryFs({ "some-other.txt": "hi" })
    expect(await loadActiveDesign(fs)).toBeNull()
  })

  it("falls back to root when pointer points at missing file", async () => {
    const fs = memoryFs({
      "_design/active.txt": "ghost",
      "DESIGN.md": MINIMAL_DESIGN,
    })
    const tokens = await loadActiveDesign(fs)
    expect(tokens?.colors?.primary).toBe("#111111")
  })
})

describe("loadActiveDesign — frontmatter hint resolution", () => {
  it("resolves `dk:<preset>` to a built-in designkit preset", async () => {
    const fs = memoryFs({})
    const tokens = await loadActiveDesign(fs, "dk:heritage")
    // Heritage preset ships in packages/design-kit/presets/heritage.md with
    // an accent value in the red family — match just the prefix to stay
    // resilient to preset edits.
    expect(tokens?.colors).toBeDefined()
    expect(tokens?.name).toBe("Heritage")
  })

  it("resolves a relative .md path via the filesystem", async () => {
    const fs = memoryFs({
      "design/brand.md": MINIMAL_DESIGN,
    })
    const tokens = await loadActiveDesign(fs, "design/brand.md")
    expect(tokens?.colors?.primary).toBe("#111111")
  })

  it("workspace file wins over hint (operator > author)", async () => {
    const fs = memoryFs({
      "DESIGN.md": MINIMAL_DESIGN, // operator-owned workspace design
    })
    const tokens = await loadActiveDesign(fs, "dk:atelier")
    // The workspace file wins; we should see the minimal design name,
    // not the Atelier preset name.
    expect(tokens?.name).toBe("Test")
  })

  it("returns null for unknown dk:<preset>", async () => {
    const fs = memoryFs({})
    expect(await loadActiveDesign(fs, "dk:made-up")).toBeNull()
  })

  it("returns null for unrecognised hint shape", async () => {
    const fs = memoryFs({})
    expect(await loadActiveDesign(fs, "gibberish")).toBeNull()
  })
})

describe("designkitExtension + render integration", () => {
  it("attaches $design and appends :root CSS vars", async () => {
    const fs = memoryFs({
      "_design/active.txt": "brand",
      "_design/brand.md": MINIMAL_DESIGN,
    })
    const template = `---
template: true
---
<h1 style="color: var(--color-primary)">{{$design.colors.primary}}</h1>
`
    const result = await render({
      template,
      filesystem: fs,
      extensions: [designkitExtension()],
    })
    // CSS vars block appended (not prepended) so it wins the cascade.
    expect(result.body).toMatch(
      /<style data-design-kit="root">[\s\S]*--color-primary:\s*#111111[\s\S]*<\/style>\s*$/
    )
    expect(result.body).toContain(
      '<h1 style="color: var(--color-primary)">#111111</h1>'
    )
  })

  it("skipStylePrepend keeps $design but suppresses the CSS block", async () => {
    const fs = memoryFs({ "DESIGN.md": MINIMAL_DESIGN })
    const template = `---
template: true
---
<p>{{$design.colors.primary}}</p>
`
    const result = await render({
      template,
      filesystem: fs,
      extensions: [designkitExtension({ skipStylePrepend: true })],
    })
    expect(result.body).not.toContain("data-design-kit")
    expect(result.body).toContain("<p>#111111</p>")
  })

  it("renders cleanly when no design is active — $design is null", async () => {
    const fs = memoryFs({})
    const template = `---
template: true
---
{{#$design}}<style>themed</style>{{/$design}}<p>ok</p>
`
    const result = await render({
      template,
      filesystem: fs,
      extensions: [designkitExtension()],
    })
    expect(result.body).not.toContain("themed")
    expect(result.body).toContain("<p>ok</p>")
    expect(result.body).not.toContain("data-design-kit")
  })

  it("CSS vars appear AFTER the template body so they win the cascade", async () => {
    const fs = memoryFs({
      "_design/active.txt": "brand",
      "_design/brand.md": MINIMAL_DESIGN,
    })
    const template = `---
template: true
---
<p>hello</p>
<style>:root { --color-primary: #override }</style>
`
    const result = await render({
      template,
      filesystem: fs,
      extensions: [designkitExtension()],
    })
    const override = result.body.indexOf("#override")
    const injected = result.body.indexOf('data-design-kit="root"')
    expect(override).toBeGreaterThanOrEqual(0)
    expect(injected).toBeGreaterThan(override)
  })

  it("uses frontmatter `design:` hint when no workspace design present", async () => {
    const fs = memoryFs({})
    const template = `---
template: true
design: dk:heritage
---
<p data-brand="{{$design.name}}">hi</p>
`
    const result = await render({
      template,
      filesystem: fs,
      extensions: [designkitExtension()],
    })
    expect(result.body).toContain('data-brand="Heritage"')
    expect(result.body).toMatch(/<style data-design-kit="root">/)
  })
})
