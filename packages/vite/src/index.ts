import type { Plugin, ViteDevServer } from "vite"
import {
    fileHash,
    insertAfterDirectives,
    type MochiManifest,
    offsetSourcemapLines,
    path
} from "@mochi-css/builder"
import { loadConfig, resolveConfig, FullContext, createBuilder, type Config, OnDiagnostic } from "@mochi-css/config"
import { diagnosticToString } from "@mochi-css/core"

const VIRTUAL_PREFIX = "virtual:mochi-css/"
const RESOLVED_PREFIX = "\0virtual:mochi-css/"
const GLOBAL_ID = "virtual:mochi-css/global.css"
const RESOLVED_GLOBAL_ID = "\0virtual:mochi-css/global.css"

/**
 * Inline options for the Mochi CSS Vite plugin.
 *
 * Most options are loaded automatically from `mochi.config.ts` — see `@mochi-css/config` for the full list.
 * Inline options passed here are merged on top of the file config.
 *
 * The only options unique to the Vite integration are `bundler` and `runner`.
 *
 * @see {@link https://github.com/Niikelion/mochi-css/tree/master/packages/config MochiConfig}
 */
export type MochiViteOptions = Partial<Pick<Config, "plugins"> & {
    entries: string[]
}>

/**
 * Vite plugin that statically extracts Mochi CSS styles from TypeScript/TSX source files
 * and serves them as virtual CSS modules.
 *
 * `mochi.config.ts` is loaded automatically from the Vite project root — you only need to
 * pass `opts` when you want to override individual options inline.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from "vite"
 * import { mochiCss } from "@mochi-css/vite"
 *
 * export default defineConfig({
 *     plugins: [mochiCss()],
 * })
 * ```
 */
export function mochiCss(opts?: MochiViteOptions): Plugin {
    let resolved: Config | undefined
    let context: FullContext | undefined
    let builder: ReturnType<typeof createBuilder> | undefined
    let server: ViteDevServer | undefined

    let manifest: MochiManifest | undefined
    // Map from hash to source path for resolving virtual modules
    const hashToSource = new Map<string, string>()

    const entries = opts?.entries ?? ["src/main.tsx"]

    const resolvedEntries = new Set(entries.map(entry => path.resolve(path.fromSystemPath(process.cwd()), entry)))

    const rebuildManifest = async (): Promise<MochiManifest | undefined> => {
        if (!builder) return undefined

        const previous = manifest
        const result = await builder.collectMochiCss()
        manifest = {
            global: result.global,
            files: result.files ?? {},
            sourcemods: result.sourcemods,
            sourcemaps: result.sourcemaps,
        }

        hashToSource.clear()
        for (const source of Object.keys(manifest.files)) {
            hashToSource.set(fileHash(source), source)
        }

        return previous
    }

    // Rebuilds run one at a time. Each save triggers its own refresh, and overlapping ones could
    // finish out of order: a slow rebuild of an older (e.g. broken) save would then overwrite the
    // manifest of a newer one and stick until the next save. Queued, every refresh reads the disk
    // after the previous one is done, so the last save always wins.
    let refreshQueue: Promise<unknown> = Promise.resolve()

    /** Re-collects CSS from disk, returning the manifest as it was before. */
    const refreshManifest = (): Promise<MochiManifest | undefined> => {
        const run = refreshQueue.then(rebuildManifest)
        refreshQueue = run.catch(() => undefined)
        return run
    }

    /**
     * Drops any transform Vite cached for `source`.
     *
     * A module transformed while the manifest was still stale keeps that output until it is
     * invalidated — refetching alone returns the same cached body.
     */
    const invalidateSource = (source: string): void => {
        const graph = server?.moduleGraph
        if (!graph) return

        for (const candidate of new Set([source, path.toSystemPath(source)])) {
            for (const mod of graph.getModulesByFile(candidate) ?? []) {
                graph.invalidateModule(mod)
            }
        }
    }

    return {
        name: "mochi-css",
        enforce: "pre",

        async configResolved(viteConfig) {
            const fileConfig = await loadConfig(viteConfig.root)
            resolved = await resolveConfig(fileConfig, opts, {
                roots: ["src"],
                splitCss: true,
            })

            const logger = viteConfig.logger

            const defaultDiagnostic: OnDiagnostic = (event) => {
                const content = diagnosticToString(event)
                switch (event.severity) {
                    case "error": return logger.error(content)
                    case "warning": return logger.warn(content)
                    case "info": return logger.info(content)
                    case "debug": {
                        if (!resolved?.debug) return
                        return logger.info(content)
                    }
                }
            }

            const onDiagnostic = resolved?.onDiagnostic ?? defaultDiagnostic

            const ctx = new FullContext(onDiagnostic)
            context = ctx
            for (const plugin of resolved.plugins) {
                plugin.onLoad?.(ctx)
            }
            builder = createBuilder(resolved, ctx)
            const result = await builder.collectMochiCss()
            manifest = { global: result.global, files: result.files ?? {}, sourcemods: result.sourcemods, sourcemaps: result.sourcemaps }

            hashToSource.clear()
            for (const source of Object.keys(manifest.files)) {
                const hash = fileHash(source)
                hashToSource.set(hash, source)
            }
        },

        buildStart() { /* CSS already collected in configResolved */ },

        resolveId(id) {
            if (id === GLOBAL_ID) return { id: RESOLVED_GLOBAL_ID }
            if (id.startsWith(VIRTUAL_PREFIX)) return { id: "\0" + id }
            return undefined
        },

        load(id) {
            if (!manifest) return undefined

            if (id === RESOLVED_GLOBAL_ID) {
                return manifest.global ?? ""
            }

            if (id.startsWith(RESOLVED_PREFIX)) {
                const hash = id.slice(RESOLVED_PREFIX.length).replace(/\.css$/, "")
                const source = hashToSource.get(hash)
                if (source) {
                    return manifest.files[source] ?? ""
                }
            }

            return undefined
        },

        configureServer(s) {
            server = s
        },

        async handleHotUpdate(ctx) {
            if (!/\.(ts|tsx|js|jsx)$/.test(ctx.file)) return
            if (!context || !builder || !manifest) return

            const oldManifest = await refreshManifest()
            if (!oldManifest || !manifest) return

            const ctxModuleSet = new Set(ctx.modules)
            const invalidatedModules = new Set<NonNullable<ReturnType<typeof ctx.server.moduleGraph.getModuleById>>>()
            const extraModules = new Set<NonNullable<ReturnType<typeof ctx.server.moduleGraph.getModuleById>>>()

            const invalidateAndCollectImporters = (mod: NonNullable<ReturnType<typeof ctx.server.moduleGraph.getModuleById>>) => {
                ctx.server.moduleGraph.invalidateModule(mod)
                invalidatedModules.add(mod)
                for (const importer of mod.importers) {
                    if (!ctxModuleSet.has(importer)) {
                        extraModules.add(importer)
                    }
                }
            }

            if (oldManifest.global !== manifest.global) {
                const mod = ctx.server.moduleGraph.getModuleById(RESOLVED_GLOBAL_ID)
                if (mod) invalidateAndCollectImporters(mod)
            }

            const allSources = new Set([...Object.keys(oldManifest.files), ...Object.keys(manifest.files)])
            for (const source of allSources) {
                if (oldManifest.files[source] !== manifest.files[source]) {
                    const hash = fileHash(source)
                    const mod = ctx.server.moduleGraph.getModuleById(`${RESOLVED_PREFIX}${hash}.css`)
                    if (mod) invalidateAndCollectImporters(mod)
                }
            }

            // Invalidate source files whose sourcemods changed so transform() re-runs with the new substitution
            const oldSourcemods = oldManifest.sourcemods ?? {}
            const newSourcemods = manifest.sourcemods ?? {}
            const allSourcemodKeys = new Set([...Object.keys(oldSourcemods), ...Object.keys(newSourcemods)])
            for (const source of allSourcemodKeys) {
                if (oldSourcemods[source] !== newSourcemods[source]) {
                    const mod = ctx.server.moduleGraph.getModuleById(source)
                    if (mod) invalidateAndCollectImporters(mod)
                    // The id lookup above only finds modules keyed by the exact source path; a
                    // file first seen during this rebuild may already be cached under its own id.
                    invalidateSource(source)
                }
            }

            return [...ctx.modules, ...invalidatedModules, ...extraModules]
        },

        async watchChange(id, change) {
            if (!/\.(ts|tsx|js|jsx)$/.test(id)) return
            if (!manifest) return

            if (change.event === "delete") {
                delete manifest.files[id]
                hashToSource.delete(fileHash(id))
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const ws = server?.hot ?? server?.ws
                ws?.send({ type: "full-reload" })
                return
            }

            if (change.event !== "create") return

            // A created file is not in the module graph yet, so handleHotUpdate never runs for
            // it and nothing else would rebuild the manifest — its styles would be missing until
            // some already-known file happened to change.
            await refreshManifest()
            invalidateSource(id)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const ws = server?.hot ?? server?.ws
            ws?.send({ type: "full-reload" })
        },

        async transform(code, id) {
            // Skip non-source files (CSS, JSON, assets, etc.)
            if (!/\.(ts|tsx|js|jsx)$/.test(id)) return undefined
            if (!context) return undefined

            // Use pre-built sourcemod if available (already includes filePreProcess + AST substitutions).
            // Fall back to live filePreProcess only when no sourcemod exists for this file.
            const sourcemod = manifest?.sourcemods?.[id]
            const transformed = sourcemod ?? await context.filePreProcess.transform(code, { filePath: id })
            // The map is only meaningful for a pre-built sourcemod; the live fallback has none.
            const sourcemod_map = sourcemod !== undefined ? manifest?.sourcemaps?.[id] : undefined

            // Global CSS (keyframes, globalCss, and all CSS when splitCss: false) comes first, right after
            // any directives ("use client", ...), which must stay at the top of the file.
            const prepend: string[] = []
            if (resolvedEntries.has(id) && manifest?.global) {
                prepend.push(`import "${GLOBAL_ID}";`)
            }

            // Per-file CSS (splitCss: true) goes after the file's code. Imports are hoisted, so it still
            // loads, but after the CSS of every module this file imports: styled(Base, ...) here then
            // comes after Base's rules and wins.
            const append: string[] = []
            if (manifest?.files?.[id] !== undefined) {
                const hash = fileHash(id)
                append.push(`import "${VIRTUAL_PREFIX}${hash}.css";`)
            }

            if (prepend.length === 0 && append.length === 0) {
                if (transformed === code) return undefined
                return sourcemod_map ? { code: transformed, map: sourcemod_map } : { code: transformed }
            }

            // Prepended imports push the source below the directives down; re-align the map.
            // Appended ones come after the last mapped line and don't move anything.
            const inserted = insertAfterDirectives(transformed, prepend, id)
            const map = sourcemod_map
                ? offsetSourcemapLines(sourcemod_map, inserted.insertedLines, inserted.insertedAtLine)
                : undefined
            const out = [inserted.code, ...append].join("\n")
            return map ? { code: out, map } : { code: out }
        },
    }

}
