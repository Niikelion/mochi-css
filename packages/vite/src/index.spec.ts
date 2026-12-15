import { describe, it, expect, vi, beforeEach } from "vitest"

const { mockTransform, mockLoadConfig, mockCollectMochiCss } = vi.hoisted(() => ({
    mockTransform: vi.fn(async (source: string, _opts: { filePath: string }) => source),
    mockLoadConfig: vi.fn(async () => ({})),
    mockCollectMochiCss: vi.fn(async (): Promise<{ files: Record<string, string>; global: string | undefined }> => ({ files: {}, global: undefined })),
}))

vi.mock("@mochi-css/config", () => ({
    loadConfig: mockLoadConfig,
    resolveConfig: vi.fn(async (_file: unknown, _opts: unknown, defaults: unknown) => ({
        plugins: [],
        roots: ["src"],
        splitCss: true,
        onDiagnostic: undefined,
        ...(defaults as object),
    })),
    FullContext: class {
        filePreProcess = {
            transform: (source: string, opts: { filePath: string }) => mockTransform(source, opts),
        }
        stages = { getAll: () => [] }
        sourceTransforms = { getAll: () => [] }
        postEvalTransforms = { getAll: () => [] }
        emitHooks = { getAll: () => [] }
        cleanup = { runAll: () => {} }
        onDiagnostic = () => {}
        initializeStages = { merged: () => undefined }
        prepareAnalysis = { merged: () => undefined }
        getFileData = { merged: () => undefined }
        invalidateFiles = { merged: () => undefined }
        resetCrossFileState = { merged: () => undefined }
        getFilesToBundle = { merged: () => undefined }
    },
    createBuilder: vi.fn(() => ({
        collectMochiCss: mockCollectMochiCss,
    })),
}))

vi.mock("@mochi-css/builder", async (importOriginal) => {
    const actual = await importOriginal()
    return {
        ...(actual as object),
        Builder: class {
            collectMochiCss() {
                return mockCollectMochiCss()
            }
        },
        RolldownBundler: class {},
        VmRunner: class {},
        fileHash: (id: string) => id.split("/").pop()?.replace(/\.[^.]+$/, "") ?? id,
    }
})

import { mochiCss } from "./index.js"
import type { Plugin } from "vite"
import { path } from "@mochi-css/builder"

type MockModule = { id: string; importers: Set<MockModule> }
type MockServer = {
    moduleGraph: {
        getModuleById: (id: string) => MockModule | undefined
        invalidateModule: (mod: MockModule) => void
    }
    hot: { send: (msg: { type: string }) => void }
}
type HotUpdateContext = {
    file: string
    server: MockServer
    modules: MockModule[]
}

type PluginHooks = {
    configResolved: (cfg: { root: string }) => Promise<void>
    buildStart: () => Promise<void>
    configureServer: (server: MockServer) => void
    handleHotUpdate: (ctx: HotUpdateContext) => Promise<MockModule[] | undefined>
    watchChange: (id: string, change: { event: string }) => Promise<void>
    transform: (code: string, id: string) => Promise<{ code: string; map?: string } | undefined>
    resolveId: (id: string) => { id: string } | undefined
    load: (id: string) => string | undefined
}

function getHooks(plugin: Plugin): PluginHooks {
    return plugin as unknown as PluginHooks
}

function makeMockServer(
    modules: Record<string, MockModule> = {},
    invalidateModule = vi.fn(),
    hotSend = vi.fn(),
): MockServer {
    return {
        moduleGraph: {
            getModuleById: (id: string) => modules[id],
            invalidateModule,
        },
        hot: { send: hotSend },
    }
}

describe("mochiCss vite plugin transform", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockLoadConfig.mockResolvedValue({})
        mockCollectMochiCss.mockResolvedValue({ files: {}, global: undefined })
        mockTransform.mockImplementation(async (source: string, _opts: { filePath: string }) => source)
    })

    async function setupPlugin(
        manifestOverride?: {
            files: Record<string, string>
            global: string | undefined
            sourcemods?: Record<string, string>
            sourcemaps?: Record<string, string>
        },
        entries?: string[],
    ) {
        const plugin = mochiCss(entries ? { entries } : undefined)
        const hooks = getHooks(plugin)

        if (manifestOverride) {
            mockCollectMochiCss.mockResolvedValue(manifestOverride)
        }

        await hooks.configResolved({ root: "/project" })
        await hooks.buildStart()

        return hooks
    }

    it("applies source transform to source files", async () => {
        mockTransform.mockImplementation(async (source: string) => source + "//transformed")
        const hooks = await setupPlugin({ files: {}, global: undefined })

        const result = await hooks.transform("const x = 1", "/src/App.tsx")
        expect(result).not.toBeUndefined()
        expect(result?.code).toContain("//transformed")
    })

    it("passes source through unchanged when code is unmodified and file has no CSS", async () => {
        // mockTransform returns source unchanged (default)
        const hooks = await setupPlugin()

        const result = await hooks.transform("const x = 1", "/src/App.tsx")
        expect(result).toBeUndefined()
    })

    it("injects CSS import alongside source transform", async () => {
        mockTransform.mockImplementation(async (source: string) => source + "//transformed")
        const hooks = await setupPlugin({
            files: { "/src/App.tsx": ".s-abc { color: red; }" },
            global: undefined,
        })

        const result = await hooks.transform("const x = 1", "/src/App.tsx")
        expect(result).not.toBeUndefined()
        expect(result?.code).toContain("//transformed")
        expect(result?.code).toContain("virtual:mochi-css/")
        expect(result?.code).toContain(".css")
    })

    it("does not transform non-source files", async () => {
        mockTransform.mockImplementation(async (source: string) => source + "\n//transformed")
        const hooks = await setupPlugin()

        const result = await hooks.transform("body { color: red; }", "/src/styles.css")
        expect(result).toBeUndefined()
    })

    it("returns the pre-built sourcemap alongside a sourcemod", async () => {
        const id = "/src/App.tsx"
        const map = JSON.stringify({ version: 3, sources: [id], names: [], mappings: "AAAA" })
        const hooks = await setupPlugin({
            files: {},
            global: undefined,
            sourcemods: { [id]: "const x = 2" },
            sourcemaps: { [id]: map },
        })

        const result = await hooks.transform("const x = 1", id)
        expect(result?.code).toBe("const x = 2")
        // No CSS import injected, so the map passes through unshifted.
        expect(JSON.parse(result?.map ?? "{}").mappings).toBe("AAAA")
    })

    it("imports a file's CSS after its code, so it follows the CSS of the modules it imports", async () => {
        const id = "/src/App.tsx"
        const map = JSON.stringify({ version: 3, sources: [id], names: [], mappings: "AAAA" })
        const hooks = await setupPlugin({
            files: { [id]: ".s-abc { color: red; }" },
            global: undefined,
            sourcemods: { [id]: 'import { Base } from "./Base"\nconst x = 2' },
            sourcemaps: { [id]: map },
        })

        const result = await hooks.transform("const x = 1", id)
        const code = result?.code ?? ""
        expect(code.indexOf("virtual:mochi-css/")).toBeGreaterThan(code.indexOf('from "./Base"'))
        // Nothing is prepended, so the map is unchanged.
        expect(JSON.parse(result?.map ?? "{}").mappings).toBe("AAAA")
    })

    it("offsets the sourcemap by the prepended global CSS import", async () => {
        const appPath = path.resolve(process.cwd(), "src/App.tsx").replaceAll("\\", "/")
        const map = JSON.stringify({ version: 3, sources: [appPath], names: [], mappings: "AAAA" })
        const hooks = await setupPlugin({
            files: { [appPath]: ".s-abc { color: red; }" },
            global: ".global { box-sizing: border-box; }",
            sourcemods: { [appPath]: "const x = 2" },
            sourcemaps: { [appPath]: map },
        }, ["src/App.tsx"])

        const result = await hooks.transform("const x = 1", appPath)
        const code = result?.code ?? ""
        expect(code.startsWith(`import "virtual:mochi-css/global.css"`)).toBe(true)
        // One import line prepended → one leading empty mapping line.
        expect(JSON.parse(result?.map ?? "{}").mappings).toBe(";AAAA")
    })

    it("injects the global CSS import after directives and offsets the sourcemap below them", async () => {
        const appPath = path.resolve(process.cwd(), "src/App.tsx").replaceAll("\\", "/")
        const map = JSON.stringify({ version: 3, sources: [appPath], names: [], mappings: "AAAA;AACA" })
        const hooks = await setupPlugin({
            files: {},
            global: ".global { box-sizing: border-box; }",
            sourcemods: { [appPath]: `"use client"\nconst x = 2` },
            sourcemaps: { [appPath]: map },
        }, ["src/App.tsx"])

        const result = await hooks.transform(`"use client"\nconst x = 1`, appPath)
        expect(result?.code).toBe(`"use client"\nimport "virtual:mochi-css/global.css";\nconst x = 2`)
        expect(JSON.parse(result?.map ?? "{}").mappings).toBe("AAAA;;AACA")
    })

    it("injects global CSS import into entry file, even when manifest has styles for that file", async () => {
        mockTransform.mockImplementation(async (source: string) => source + "\n//transformed")

        const appPath = path.resolve(process.cwd(), "src/App.tsx").replaceAll("\\", "/")

        const hooks = await setupPlugin({
            files: { [appPath]: ".s-abc { color: red; }" },
            global: ".global { box-sizing: border-box; }",
        }, ["src/App.tsx"])

        const result = await hooks.transform("const x = 1", appPath)
        expect(result).not.toBeUndefined()
        // GLOBAL_ID = "virtual:mochi-css/global.css" — imported without extra .css suffix
        expect(result?.code).toContain(`import "virtual:mochi-css/global.css"`)
    })

    it("injects global CSS import into entry file even when file has no per-file CSS (splitCss: false)", async () => {
        const appPath = path.resolve(process.cwd(), "src/App.tsx").replaceAll("\\", "/")

        const hooks = await setupPlugin({
            files: {},
            global: ".global { box-sizing: border-box; }",
        }, ["src/App.tsx"])

        const result = await hooks.transform("const x = 1", appPath)
        expect(result).not.toBeUndefined()
        expect(result?.code).toContain(`import "virtual:mochi-css/global.css"`)
        expect(result?.code).not.toContain("virtual:mochi-css/App.css")
    })

    it("resolveId returns resolved id for virtual modules", async () => {
        const hooks = await setupPlugin()

        expect(hooks.resolveId("virtual:mochi-css/global.css")?.id).toBe("\0virtual:mochi-css/global.css")
        expect(hooks.resolveId("virtual:mochi-css/abc123.css")?.id).toBe("\0virtual:mochi-css/abc123.css")
        expect(hooks.resolveId("some-other-module")).toBeUndefined()
    })

    it("load returns raw CSS for global virtual module", async () => {
        const hooks = await setupPlugin({
            files: {},
            global: ".global { color: blue; }",
        })

        // RESOLVED_GLOBAL_ID = "\0virtual:mochi-css/global.css"
        const result = hooks.load("\0virtual:mochi-css/global.css")
        expect(result).toBe(".global { color: blue; }")
    })

    it("load returns raw per-file CSS for hashed virtual module", async () => {
        mockCollectMochiCss.mockResolvedValue({
            files: { "/src/App.tsx": ".s-abc { color: red; }" },
            global: undefined,
        })
        const hooks = await setupPlugin()

        // The hash is computed by fileHash — mocked as basename without extension
        // load strips ".css" suffix before hashToSource lookup
        const result = hooks.load("\0virtual:mochi-css/App.css")
        expect(result).toBe(".s-abc { color: red; }")
    })

    it("load returns empty string for global when no global CSS", async () => {
        const hooks = await setupPlugin({ files: {}, global: undefined })

        const result = hooks.load("\0virtual:mochi-css/global.css")
        expect(result).toBe("")
    })

    it("load returns undefined when manifest is not ready", async () => {
        const plugin = mochiCss()
        const hooks = getHooks(plugin)
        // configResolved not called — manifest stays undefined

        const result = hooks.load("\0virtual:mochi-css/global.css")
        expect(result).toBeUndefined()
    })

    it("skips transform when context not yet initialized", async () => {
        // Don't call configResolved — context stays undefined
        const plugin = mochiCss()
        const hooks = getHooks(plugin)

        mockTransform.mockImplementation(async (source: string) => source + "\n//transformed")

        const result = await hooks.transform("const x = 1", "/src/App.tsx")
        expect(result).toBeUndefined()
    })
})

describe("mochiCss vite plugin HMR", () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockLoadConfig.mockResolvedValue({})
        mockCollectMochiCss.mockResolvedValue({ files: {}, global: undefined })
        mockTransform.mockImplementation(async (source: string) => source)
    })

    async function setupPlugin(initial: { files: Record<string, string>; global?: string }) {
        const plugin = mochiCss()
        const hooks = getHooks(plugin)

        mockCollectMochiCss.mockResolvedValue({ files: initial.files, global: initial.global })
        await hooks.configResolved({ root: "/project" })
        await hooks.buildStart()

        return hooks
    }

    it("handleHotUpdate invalidates per-file virtual module when CSS changes", async () => {
        const hooks = await setupPlugin({ files: { "/src/App.tsx": ".old { color: red; }" } })

        // module ID uses hash + ".css" — fileHash mock returns basename without ext → "App.css"
        const cssModule: MockModule = { id: "\0virtual:mochi-css/App.css", importers: new Set() }
        const invalidateModule = vi.fn()
        const mockServer = makeMockServer({ "\0virtual:mochi-css/App.css": cssModule }, invalidateModule)

        mockCollectMochiCss.mockResolvedValue({ files: { "/src/App.tsx": ".new { color: blue; }" }, global: undefined })

        const result = await hooks.handleHotUpdate({ file: "/src/App.tsx", server: mockServer, modules: [] })

        expect(invalidateModule).toHaveBeenCalledWith(cssModule)
        expect(result).toContain(cssModule)
    })

    it("handleHotUpdate keeps the latest save's CSS when an earlier rebuild finishes last", async () => {
        const hooks = await setupPlugin({ files: { "/src/App.tsx": ".old { color: red; }" } })
        const mockServer = makeMockServer()

        // The first save is broken and its rebuild is slow; the second save fixes it and is fast.
        type Manifest = { files: Record<string, string>; global: string | undefined }
        let finishBroken: (m: Manifest) => void = () => {}
        mockCollectMochiCss
            .mockImplementationOnce(() => new Promise<Manifest>((resolve) => { finishBroken = resolve }))
            .mockResolvedValueOnce({ files: { "/src/App.tsx": ".fixed { color: teal; }" }, global: undefined })

        const broken = hooks.handleHotUpdate({ file: "/src/App.tsx", server: mockServer, modules: [] })
        const fixed = hooks.handleHotUpdate({ file: "/src/App.tsx", server: mockServer, modules: [] })
        await new Promise((r) => setTimeout(r, 0))
        finishBroken({ files: {}, global: undefined })
        await Promise.all([broken, fixed])

        expect(hooks.load("\0virtual:mochi-css/App.css")).toBe(".fixed { color: teal; }")
    })

    it("handleHotUpdate does not invalidate when CSS is unchanged", async () => {
        const hooks = await setupPlugin({ files: { "/src/App.tsx": ".s-abc { color: red; }" } })

        const invalidateModule = vi.fn()
        const mockServer = makeMockServer({}, invalidateModule)

        mockCollectMochiCss.mockResolvedValue({ files: { "/src/App.tsx": ".s-abc { color: red; }" }, global: undefined })

        await hooks.handleHotUpdate({ file: "/src/App.tsx", server: mockServer, modules: [] })

        expect(invalidateModule).not.toHaveBeenCalled()
    })

    it("handleHotUpdate invalidates global virtual module when global CSS changes", async () => {
        const hooks = await setupPlugin({ files: {}, global: ".old { margin: 0; }" })

        // RESOLVED_GLOBAL_ID = "\0virtual:mochi-css/global.css"
        const globalModule: MockModule = { id: "\0virtual:mochi-css/global.css", importers: new Set() }
        const invalidateModule = vi.fn()
        const mockServer = makeMockServer({ "\0virtual:mochi-css/global.css": globalModule }, invalidateModule)

        mockCollectMochiCss.mockResolvedValue({ files: {}, global: ".new { margin: 0; padding: 0; }" })

        const result = await hooks.handleHotUpdate({ file: "/src/index.ts", server: mockServer, modules: [] })

        expect(invalidateModule).toHaveBeenCalledWith(globalModule)
        expect(result).toContain(globalModule)
    })

    it("handleHotUpdate skips non-source files", async () => {
        const hooks = await setupPlugin({ files: {} })

        const mockServer = makeMockServer()
        await hooks.handleHotUpdate({ file: "/src/styles.css", server: mockServer, modules: [] })

        expect(mockCollectMochiCss).toHaveBeenCalledTimes(1) // only from configResolved
    })

    it("handleHotUpdate preserves ctx.modules in return value", async () => {
        const hooks = await setupPlugin({ files: {} })

        const existingModule: MockModule = { id: "/src/App.tsx", importers: new Set() }
        const mockServer = makeMockServer()

        mockCollectMochiCss.mockResolvedValue({ files: {}, global: undefined })

        const result = await hooks.handleHotUpdate({ file: "/src/App.tsx", server: mockServer, modules: [existingModule] })

        expect(result).toContain(existingModule)
    })

    it("watchChange on delete removes file from manifest and sends full-reload", async () => {
        const hooks = await setupPlugin({ files: { "/src/App.tsx": ".s-abc { color: red; }" } })

        const hotSend = vi.fn()
        const mockServer = makeMockServer({}, vi.fn(), hotSend)
        hooks.configureServer(mockServer)

        await hooks.watchChange("/src/App.tsx", { event: "delete" })

        expect(hooks.load("\0virtual:mochi-css/App.css")).toBeUndefined()
        expect(hotSend).toHaveBeenCalledWith({ type: "full-reload" })
    })

    it("watchChange ignores non-delete events", async () => {
        const hooks = await setupPlugin({ files: { "/src/App.tsx": ".s-abc { color: red; }" } })

        const hotSend = vi.fn()
        const mockServer = makeMockServer({}, vi.fn(), hotSend)
        hooks.configureServer(mockServer)

        await hooks.watchChange("/src/App.tsx", { event: "update" })

        expect(hotSend).not.toHaveBeenCalled()
    })
})
