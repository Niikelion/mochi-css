import { describe, it, expect, vi, beforeEach } from "vitest"

const { mockStatSync, mockReadFileSync, mockBuildCssOnce } = vi.hoisted(() => ({
    mockStatSync: vi.fn((_p: string) => undefined as { mtimeMs: number } | undefined),
    mockReadFileSync: vi.fn((_p: string, _enc: string) => "{}"),
    mockBuildCssOnce: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("fs", () => ({
    default: {
        statSync: (p: string, _opts?: unknown) => mockStatSync(p),
        readFileSync: (p: string, enc: string) => mockReadFileSync(p, enc),
    },
}))

vi.mock("./watcher.js", () => ({
    buildCssOnce: mockBuildCssOnce,
}))

import mochiLoader from "./loader.js"

let testMtime = 0
function nextMtime() {
    return ++testMtime
}

function makeCtx(overrides?: { resourcePath?: string; manifestPath?: string }) {
    const callback = vi.fn()
    const ctx = {
        resourcePath: overrides?.resourcePath ?? "/project/src/App.tsx",
        getOptions: () => ({
            manifestPath: overrides?.manifestPath ?? "/project/.mochi/manifest.json",
        }),
        addDependency: vi.fn(),
        async: () => callback,
    }
    return { ctx, callback }
}

describe("mochiLoader", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockStatSync.mockReturnValue(undefined)
    })

    it("passes source through unchanged when manifest does not exist", async () => {
        const { ctx, callback } = makeCtx()
        mochiLoader.call(ctx, "const x = 1")
        await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(null, "const x = 1"))
    })

    it("passes source through unchanged when manifest has no entries for this file", () => {
        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(JSON.stringify({ files: {} }))

        const { ctx, callback } = makeCtx()
        mochiLoader.call(ctx, "const x = 1")
        expect(callback).toHaveBeenCalledWith(null, "const x = 1")
    })

    it("applies sourcemod from manifest", () => {
        const resourcePath = "/project/src/App.tsx"
        const original = "const x = 1\n"
        const modified = "const x = 2\n"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({ files: {}, sourcemods: { [resourcePath]: modified } }),
        )

        const { ctx, callback } = makeCtx({ resourcePath })
        mochiLoader.call(ctx, original)
        expect(callback).toHaveBeenCalledWith(null, modified)
    })

    it("injects CSS import from manifest", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({ files: { [resourcePath]: "/project/.mochi/abc123.css" } }),
        )

        const { ctx, callback } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, "const x = 1")

        const result = callback.mock.calls[0]?.[1] as string
        expect(result).toContain("abc123.css")
    })

    it("injects CSS import with sourcemod applied", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"
        const original = "const x = 1\n"
        const modified = "const x = 2\n"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: { [resourcePath]: "/project/.mochi/abc123.css" },
                sourcemods: { [resourcePath]: modified },
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, original)

        const result = callback.mock.calls[0]?.[1] as string
        expect(result).toContain("abc123.css")
        expect(result).toContain("const x = 2")
    })

    it("passes the sourcemap as the callback's third argument when present", () => {
        const resourcePath = "/project/src/App.tsx"
        const modified = "const x = 2\n"
        const map = JSON.stringify({ version: 3, sources: [resourcePath], names: [], mappings: "AAAA" })

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: {},
                sourcemods: { [resourcePath]: modified },
                sourcemaps: { [resourcePath]: map },
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath })
        mochiLoader.call(ctx, "const x = 1\n")

        const call = callback.mock.calls[0]
        expect(call?.[1]).toBe(modified)
        // No CSS imports prepended, so the map is passed through unshifted.
        expect((call?.[2] as { mappings: string }).mappings).toBe("AAAA")
    })

    it("imports a file's CSS after its code without moving the sourcemap", () => {
        const resourcePath = "/project/src/App.tsx"
        const modified = "const x = 2\n"
        const map = JSON.stringify({ version: 3, sources: [resourcePath], names: [], mappings: "AAAA" })

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: { [resourcePath]: "/project/.mochi/abc123.css" },
                sourcemods: { [resourcePath]: modified },
                sourcemaps: { [resourcePath]: map },
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath })
        mochiLoader.call(ctx, "const x = 1\n")

        const call = callback.mock.calls[0]
        const code = call?.[1] as string
        expect(code.indexOf("abc123.css")).toBeGreaterThan(code.indexOf("const x = 2"))
        // Nothing is prepended, so the map is unchanged.
        expect((call?.[2] as { mappings: string }).mappings).toBe("AAAA")
    })

    it("injects global CSS import alongside per-file CSS (splitCss: true)", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: { [resourcePath]: "/project/.mochi/abc123.css" },
                global: "/project/.mochi/global.css",
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, "const x = 1")

        const result = callback.mock.calls[0]?.[1] as string
        expect(result).toContain("abc123.css")
        expect(result).toContain("global.css")
    })

    it("injects global CSS after directives and offsets the sourcemap below them", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: { [resourcePath]: "/project/.mochi/abc123.css" },
                global: "/project/.mochi/global.css",
                sourcemods: { [resourcePath]: `"use client"\nconst x = 2` },
                sourcemaps: { [resourcePath]: JSON.stringify({ version: 3, sources: [], names: [], mappings: "AAAA;AACA" }) },
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, `"use client"\nconst x = 1`)

        expect(callback.mock.calls[0]?.[1]).toBe(
            `"use client"\nimport "../.mochi/global.css";\nconst x = 2\nimport "../.mochi/abc123.css";`,
        )
        expect((callback.mock.calls[0]?.[2] as { mappings: string }).mappings).toBe("AAAA;;AACA")
    })

    it("injects global CSS even when file has no per-file CSS entry (splitCss: false)", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({
                files: {},
                global: "/project/.mochi/global.css",
            }),
        )

        const { ctx, callback } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, "const x = 1")

        const result = callback.mock.calls[0]?.[1] as string
        expect(result).toContain("global.css")
    })

    it("tracks manifest and CSS file as webpack dependencies", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const resourcePath = "/project/src/App.tsx"

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({ files: { [resourcePath]: "/project/.mochi/abc123.css" } }),
        )

        const { ctx } = makeCtx({ resourcePath, manifestPath })
        mochiLoader.call(ctx, "const x = 1")

        expect(ctx.addDependency).toHaveBeenCalledWith(manifestPath)
        expect(ctx.addDependency).toHaveBeenCalledWith(expect.stringContaining("abc123.css"))
    })

    it("calls callback with error when manifest is invalid JSON", () => {
        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue("not valid json")

        const { ctx, callback } = makeCtx()
        mochiLoader.call(ctx, "const x = 1")

        expect(callback.mock.calls[0]?.[0]).toBeInstanceOf(Error)
    })

    it("matches manifest key with Windows-style backslash resourcePath", () => {
        const resourcePath = "C:\\project\\src\\App.tsx"
        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({ files: { "C:/project/src/App.tsx": "/project/.mochi/abc123.css" } }),
        )
        const { ctx, callback } = makeCtx({ resourcePath })
        mochiLoader.call(ctx, "const x = 1")
        expect(callback.mock.calls[0]?.[1] as string).toContain("abc123.css")
    })

    it("applies sourcemod using Windows-style backslash resourcePath", () => {
        const resourcePath = "C:\\project\\src\\App.tsx"
        const normalizedKey = "C:/project/src/App.tsx"
        const original = "const x = 1\n"
        const modified = "const x = 2\n"
        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        mockReadFileSync.mockReturnValue(
            JSON.stringify({ files: {}, sourcemods: { [normalizedKey]: modified } }),
        )
        const { ctx, callback } = makeCtx({ resourcePath })
        mochiLoader.call(ctx, original)
        expect(callback).toHaveBeenCalledWith(null, modified)
    })

    it("caches manifest across calls with the same mtime", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        const mtime = nextMtime()
        mockStatSync.mockReturnValue({ mtimeMs: mtime })
        mockReadFileSync.mockReturnValue(JSON.stringify({ files: {} }))

        const { ctx: ctx1 } = makeCtx({ manifestPath })
        const { ctx: ctx2 } = makeCtx({ manifestPath })
        mochiLoader.call(ctx1, "const x = 1")
        mochiLoader.call(ctx2, "const x = 2")

        // readFileSync called only once — second invocation used the cache
        expect(mockReadFileSync).toHaveBeenCalledTimes(1)
    })

    it("re-reads manifest when mtime changes", () => {
        const manifestPath = "/project/.mochi/manifest.json"
        mockReadFileSync.mockReturnValue(JSON.stringify({ files: {} }))

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        const { ctx: ctx1 } = makeCtx({ manifestPath })
        mochiLoader.call(ctx1, "const x = 1")

        mockStatSync.mockReturnValue({ mtimeMs: nextMtime() })
        const { ctx: ctx2 } = makeCtx({ manifestPath })
        mochiLoader.call(ctx2, "const x = 2")

        expect(mockReadFileSync).toHaveBeenCalledTimes(2)
    })
})
