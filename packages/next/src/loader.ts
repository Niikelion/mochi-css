import fs from "fs"
import path from "path"
import { insertAfterDirectives, offsetSourcemapLines } from "@mochi-css/builder"
import { buildCssOnce } from "./watcher.js"

type DiskManifest = {
    global?: string
    files: Record<string, string>
    sourcemods?: Record<string, string>
    sourcemaps?: Record<string, string>
}

type ManifestCache = { path: string; mtime: number; manifest: DiskManifest }
let manifestCache: ManifestCache | undefined
// Shared across all concurrent loader invocations so buildCssOnce runs only once.
let onDemandBuild: Promise<void> | undefined

function readManifest(manifestPath: string): DiskManifest | null {
    const stat = fs.statSync(manifestPath, { throwIfNoEntry: false })
    if (!stat) return null
    if (manifestCache?.path === manifestPath && manifestCache.mtime === stat.mtimeMs) {
        return manifestCache.manifest
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as DiskManifest
    manifestCache = { path: manifestPath, mtime: stat.mtimeMs, manifest }
    return manifest
}

type LoaderContext = {
    resourcePath: string
    getOptions(): { manifestPath: string }
    addDependency(path: string): void
    async(): (err: Error | null, content?: string, sourceMap?: unknown) => void
}

function injectImports(
    ctx: LoaderContext,
    manifest: DiskManifest,
    source: string,
): { code: string; prependedLines: number; prependedAtLine: number } {
    const prepend: string[] = []
    const append: string[] = []
    const sourceDir = path.dirname(ctx.resourcePath)

    function toImportPath(absPath: string): string {
        let rel = path.relative(sourceDir, absPath).replaceAll("\\", "/")
        if (!rel.startsWith(".")) rel = "./" + rel
        return rel
    }

    // Import global CSS first (keyframes, globalCss, and all CSS when splitCss: false), right after
    // any directives ("use client", ...), which must stay at the top of the file.
    if (manifest.global) {
        const absoluteGlobalPath = path.resolve(manifest.global)
        prepend.push(`import ${JSON.stringify(toImportPath(absoluteGlobalPath))};`)
        ctx.addDependency(absoluteGlobalPath)
    }

    // Per-file CSS (splitCss: true) goes after the file's code. Imports are hoisted, so it still
    // loads, but after the CSS of every module this file imports: styled(Base, ...) here then
    // comes after Base's rules and wins.
    const cssPath = manifest.files[ctx.resourcePath.replaceAll("\\", "/")]
    if (cssPath) {
        const absoluteCssPath = path.resolve(cssPath)
        append.push(`import ${JSON.stringify(toImportPath(absoluteCssPath))};`)
        ctx.addDependency(absoluteCssPath)
    }

    if (prepend.length === 0 && append.length === 0) return { code: source, prependedLines: 0, prependedAtLine: 0 }
    const inserted = insertAfterDirectives(source, prepend, ctx.resourcePath)
    return {
        code: [inserted.code, ...append].join("\n"),
        prependedLines: inserted.insertedLines,
        prependedAtLine: inserted.insertedAtLine,
    }
}

/**
 * Webpack/Turbopack loader that:
 * 1. Applies source transforms from the manifest (sourcemods produced by the builder pipeline).
 * 2. Injects CSS `import` statements for per-file styles.
 *
 * With webpack the manifest is already present (written by the beforeRun plugin).
 * With Turbopack there is no beforeRun hook, so the first invocation triggers buildCssOnce()
 * and waits for it before reading the manifest. All concurrent invocations share the same
 * promise so the build runs only once.
 */
export default function mochiLoader(this: LoaderContext, source: string): void {
    const { manifestPath } = this.getOptions()
    const callback = this.async()
    const resourcePath = this.resourcePath

    this.addDependency(manifestPath)

    void (async () => {
        try {
            let manifest = readManifest(manifestPath)

            if (!manifest) {
                onDemandBuild ??= buildCssOnce(path.dirname(manifestPath))
                await onDemandBuild
                manifest = readManifest(manifestPath)
            }

            if (!manifest) {
                callback(null, source)
                return
            }

            const key = resourcePath.replaceAll("\\", "/")
            const sourcemod = manifest.sourcemods?.[key]
            const transformed = sourcemod ?? source
            // The map is only meaningful when we substituted a pre-built sourcemod.
            const sourcemodMap = sourcemod !== undefined ? manifest.sourcemaps?.[key] : undefined

            const { code, prependedLines, prependedAtLine } = injectImports(this, manifest, transformed as string)

            if (!sourcemodMap) {
                callback(null, code)
                return
            }

            const offsetMap = offsetSourcemapLines(sourcemodMap, prependedLines, prependedAtLine)
            callback(null, code, JSON.parse(offsetMap) as object)
        } catch (err: unknown) {
            callback(err instanceof Error ? err : new Error(String(err)))
        }
    })()
}
