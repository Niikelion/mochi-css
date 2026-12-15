# @mochi-css/builder

## 8.2.1

### Patch Changes

- 0dd0fcf: Styles can now read values through a namespace import, such as ``[`&:hover ${ui.Icon}`]`` or `color: tokens.red` after `import * as ui from "./icon"`. Extraction used to ignore namespace imports, so the file failed with `ui is not defined` and lost its styles. `BindingDeclarator` in `@mochi-css/builder` now allows an `ImportNamespaceSpecifier`.

## 8.2.0

### Minor Changes

- 430746a: Injected imports are now inserted after file directives (`"use client"`, `"use server"`, ...) instead of before them

    The Vite plugin now runs CSS rebuilds one at a time, so a slow rebuild of an older save can no longer overwrite the CSS of a newer one during HMR

## 8.1.0

### Minor Changes

- 9f143ea: New `assetExtensions` option in `mochi.config.ts` adds file extensions that count as assets, on top of the built-in stylesheet, image, font, data and media types: `defineConfig({ assetExtensions: ["glsl", "riv"] })`. Local imports of those files aren't reported when they can't be resolved as modules. Builder exposes it as `BuilderOptions.assetExtensions` and `StageContext.assetExtensions`, and plugins' `isAssetImport` takes the extra list as a second argument.

## 8.0.0

### Major Changes

- c767356: Graceful per-file error isolation during CSS extraction, with diagnostics mapped all the way
  back to the original source file (#44).

    Same per-file `try`/`catch` isolation as the sibling PR (extraction no longer aborts for the
    entire project when one file throws at module scope — see that changeset for the full
    rationale), but goes further on the diagnostic-quality side: `MOCHI_FILE_EXEC`'s `line`/`column`
    are now resolved through **two** hops of sourcemap lookup instead of one, landing on the exact
    line in the user's **original** file rather than a position in the extracted/minimized
    intermediate.

    This required widening the `getFilesToBundle` hook's return shape everywhere it's threaded:
    - **`@mochi-css/builder`** — `ExtractedFile = { code: string; map?: string }` is now exported;
      `getFilesToBundle` returns `Record<string, ExtractedFile | null>` instead of
      `Record<string, string | null>`. `RolldownBundler.bundle()` now passes an explicit `dir` to
      Rolldown so the bundle sourcemap's relative source paths are predictable enough to resolve
      back to each file's own map. **Breaking** for custom `Bundler` implementations (same as the
      sibling PR) and for any `BuilderOptions.getFilesToBundle` implementation.
    - **`@mochi-css/config`** — `GetFilesToBundleHookProvider.register()`'s callback return type
      changed to match. **Breaking** for any plugin directly registering a `getFilesToBundle` hook.
    - **`@mochi-css/plugins`** — `extractRelevantSymbols` now prints each file with
      `sourceMaps: true`, returning `{ code, map }` instead of a bare string.

    ## Alternative

    A sibling PR keeps the same Part A but does only the first sourcemap hop (bundle position →
    extracted/minimized file position), without touching `getFilesToBundle`'s return shape at all —
    smaller, lower-risk, doesn't reach the original file's exact line. This PR exists to compare the
    two directly.

- c767356: Graceful per-file error isolation during CSS extraction, with sourcemap-mapped diagnostics (#44).

    Previously, all extracted files are bundled and executed together in one shared script (required
    for cross-file imports, wildcard re-exports, and derived-extractor propagation to resolve
    correctly) — so a runtime throw anywhere in one file's module-level code aborted extraction for
    the **entire project**, and on every dev-server HMR recollect, not just the initial build.

    **`@mochi-css/plugins`** — each extracted file's generated module body is now wrapped in a
    `try`/`catch` at code-generation time. Exported bindings are pre-declared as `let` outside the
    `try` and assigned inside it, so if the assignment never runs (an earlier statement in that file
    threw), the export still exists — just `undefined` — instead of crashing module linking for the
    whole shared script. On catch, a new `MOCHI_FILE_EXEC` warning diagnostic names the file and the
    real error message. Handles `const`/`let` (single, multi-declarator, destructured), `function`/
    `class` declarations, and `export default`.

    **`@mochi-css/builder`** — `MOCHI_FILE_EXEC` diagnostics now carry a real `line`/`column`,
    resolved from the bundler's own sourcemap rather than left blank. This required a breaking change:
    `Bundler.bundle()` now returns `Promise<{ code: string; map?: SourceMap }>` instead of
    `Promise<string>` — anyone implementing a custom `Bundler` needs to update their return shape.
    `RolldownBundler` now requests `sourcemap: true` from Rolldown accordingly.

    Net effect: a broken file now degrades to "no styles from that file, plus a diagnostic with a
    usable position" instead of taking down extraction for every file in the project — including
    mid dev-server session, where fixing the broken file recovers extraction without restarting the
    dev server.

## 7.2.1

### Patch Changes

- 3ddc344: Fix wildcard re-exports dropping styles.

    Two related bugs:
    1. **Path-separator mismatch on Windows** — `Builder.buildResolveImport` compared paths
       from the pipeline's posix-normalized `path` util against module `filePath`s that
       sometimes carried Windows-style backslashes (produced by any code that used node's
       `path.resolve` before handing the module to the builder). Every wildcard barrel on
       Windows silently dropped its `namespaceReexports`, even for plain specifiers like
       `export * from "./component"`.
    2. **`.js`-suffixed specifiers** — `export * from "./component.js"` (as tsc emits under
       NodeNext / `verbatimModuleSyntax`) was never resolved back to `./component.ts` because
       the resolver only appended extensions instead of stripping the `.js` first.

    Both fixes apply to both the analysis-side resolver (`Builder.buildResolveImport`) and
    the Rolldown virtual-fs plugin (`Bundler.tryResolve`) via a shared `resolveCandidates`
    helper.

## 7.2.0

### Minor Changes

- 55a7261: Emit sourcemaps for extracted source files.

    The extraction pipeline reprints each touched file from its mutated AST but previously
    returned the result with no sourcemap, so the chain back to the original source was severed
    at Mochi and everything downstream pointed at the reprinted intermediate.

    The builder now produces a sourcemap for every emitted source, composing the printer map with
    a map for the pre-parse `filePreProcess` string edit so positions trace all the way back to
    the original file. `collectMochiCss` returns these as `sourcemaps`, and the Vite `transform`
    and Next.js loader now forward them (offset for any injected CSS `import` lines) so dev tools
    map generated code to the real source. esbuild and full PostCSS plumbing are unchanged for now.

## 7.1.0

### Minor Changes

- b9b7d73: Add `createClassRemapPlugin()`: a standalone MochiPlugin that remaps CSS class names to a shorter file-hash-prefix + sequential-index scheme, improving gzip compression. Adds `postProcessHooks` pipeline phase to Builder (runs after emitHooks with access to mutable CSS ASTs and JS file ASTs). Adds `emitCssAst()` to `AnalysisContext` for deferred CSS serialization. Adds `generateCssAst()`, `emitCssChunks()`, and `getIdentifierLiterals()` to `StyleGenerator`; `generateStyles()` is now concrete with a default that serializes from `generateCssAst()`. `createClassRemapPlugin` now accepts an optional `ClassRemapOptions` argument with a `remapFn` callback to override the default naming scheme. Introduces `generatorsStageDef` analysis stage: generators are now exposed via the stage runner rather than the `createExtractorsPlugin` return value; `createClassRemapPlugin` no longer takes an `extractorsPlugin` argument.

## 7.0.0

### Major Changes

- 867321a: Refactor stage initialization: stages receive a `StageContext` object instead of a bare `CacheRegistry`, and per-file callbacks are moved into the stage runner itself.

    **`@mochi-css/builder`**
    - `StageDefinition.init` first parameter is now `StageContext` (`{ registry, log, resolveImport }`) instead of `CacheRegistry`; destructure `{ registry }` to preserve existing behavior
    - `BuilderOptions.onDiagnostic` is now required (was optional); pass `() => {}` if unused
    - `BuilderOptions.initializeStages` callback signature changed from `(runner, modules, resolveImport, onDiagnostic) => void` to `(runner) => void`
    - `StageRunner` constructor now accepts `(modules, stages, onDiagnostic, resolveImport)`; callers no longer need to seed module data manually
    - New export: `StageContext` type

    **`@mochi-css/plugins`**
    - `ImportSpecStageOut.fileCallbacks` (`FileInput<FileCallbacks>`) removed — `resolveImport` and `log` are now accessible via `StageContext` in `init()`
    - `FileCallbacks` type removed
    - `BindingStage` and `ExportsStage` no longer depend on `importStageDef`

    **`@mochi-css/config`**
    - `InitializeStagesHookProvider.register` callback type narrowed to `(runner: StageRunner) => void`

    **`@mochi-css/stitches`**
    - `StitchesGenerator.collectArgs` return type changed from `Record<string, StyleGenerator>` to `void`; sub-generators are now accessible via `getLastSubGenGroup()` instead of the return value

## 6.0.0

### Major Changes

- 2bec524: Refactored CacheEngine to make file data (filePath + ast) a first-class concept, and replaced stage factory functions with static stage definitions.

    **`@mochi-css/core`**
    - `MochiError`, `getErrorMessage`, `Diagnostic`, `OnDiagnostic`, `diagnosticToString`, and `reportGlobalDiagnostic` are now exported from `@mochi-css/core`. These were previously exported from `@mochi-css/builder`; update your imports accordingly.

    **`@mochi-css/builder`**
    - `MochiError`, `getErrorMessage`, `Diagnostic`, and `OnDiagnostic` removed — import from `@mochi-css/core` instead
    - `FileInput<T>` no longer has a `.cache` wrapper — call `.for(filePath)` directly (was `.cache.for(filePath)`)
    - `createCacheRegistry` removed — cache engine construction is now internal; use `new StageRunner(filePaths, stages)` and access via `runner.engine`
    - `CacheRegistry` gains `fileData: FileCache<FileInfo>` and `projectInput<T>(): ProjectInput<T>`
    - New exports: `CacheEngine`, `FileInfo`, `ProjectInput`, `Cached`, `NodeCache`
    - `StageRunner` exposes `engine: CacheEngine` for setting file data from outside
    - `getOrInsert`, `isLocalImport`, `propagateUsagesFromRef`, `propagateUsagesFromExpr`, and `ReexportResolver` removed — now exported from `@mochi-css/plugins`
    - `FileView` type removed — plugin authors using `FileView` should use `FileInfo` from `@mochi-css/plugins` instead
    - `generateMinimalModuleItem`, `pruneUnusedPatternParts`, `isPatternPropertyUsed`, and `isPatternElementUsed` now accept `Set<BindingInfo>` as their second parameter instead of `FileView`

    **`@mochi-css/plugins`**
    - Stage factory functions removed: `makeImportSpecStage`, `makeDerivedExtractorStage`, `makeStyleExprStage`, `makeBindingStage`, `makeCrossFileDerivedStage` — replaced by static exports `importStageDef`, `derivedStageDef`, `styleExprStageDef`, `bindingStageDef`, `crossFileDerivedStageDef`
    - Stage symbols removed: `IMPORT_SPEC_STAGE`, `DERIVED_EXTRACTOR_STAGE`, `STYLE_EXPR_STAGE`, `BINDING_STAGE`, `CROSS_FILE_DERIVED_STAGE`
    - `FileData` type removed; replaced by `FileCallbacks` (`{ resolveImport, onDiagnostic }`)
    - `ImportSpecStageOut` no longer has `fileData`; exposes `extractors: ProjectInput<ExtractorLookup>` and `fileCallbacks: FileInput<FileCallbacks>` instead
    - All downstream stage outputs no longer carry a `fileData` field
    - `initializeStages` callers must use `runner.engine.fileData.set(filePath, { filePath, ast })` and set `importOut.extractors` + `importOut.fileCallbacks` separately
    - New `exportsStage` tracks per-file reexports (`export { foo } from "./source"`, `export * from "./source"`) as `Map<resolvedSourcePath, ReexportEntry[]>` and `Set<resolvedSourcePath>`, enabling correct cross-file reference resolution
    - New exports: `exportsStage`, `ExportsStageOut`, `ExportsStageResult`, `ReexportEntry`
    - New exports moved from `@mochi-css/builder`: `getOrInsert`, `isLocalImport`, `propagateUsagesFromRef`, `propagateUsagesFromExpr`, `ReexportResolver`

### Patch Changes

- 2bec524: Fixed several bugs that caused build failures in projects using barrel/reexport files.

    **`@mochi-css/builder`**
    - `RolldownBundler` now resolves directory imports to `index.ts` / `index.tsx` / `index.js` / `index.jsx` inside the virtual file system (e.g. `import { foo } from "../../components/banner"` where `banner/` is a directory with an `index.ts`)

    **`@mochi-css/plugins`**
    - Barrel files (`export * from "./..."` / `export { x } from "./..."`) are now included in the `.mochi/` bundle with their reexport declarations instead of being omitted. Previously, any source file that imported from a barrel whose exports had no CSS expressions would fail to bundle with an `UNRESOLVED_IMPORT` error.
    - `ReexportResolver` (from `@mochi-css/plugins`) is now wired into `prepareAnalysis` and `getFilesToBundle` so that CSS argument propagation correctly traces symbols imported through barrel files. This fixes the "unresolved symbol" error when a `css()` call argument referenced a binding imported via a reexport chain.

    **`@mochi-css/vanilla`**
    - `MochiCSS.selector` now uses `""` join (compound selector) consistently — corrected test expectations that incorrectly assumed comma-separated output.
    - `styledIdPlugin` is no longer re-exported from `@mochi-css/vanilla/config` — import it from `@mochi-css/plugins` directly.

    **`@mochi-css/vanilla-react`**
    - `styledIdPlugin` is no longer re-exported from `@mochi-css/vanilla-react/config` — import it from `@mochi-css/plugins` directly.

    **`@mochi-css/vite`**
    - `handleHotUpdate` now includes the invalidated virtual CSS modules in its return value, ensuring browsers receive the HMR update for changed styles.

- Updated dependencies [2bec524]
    - @mochi-css/core@6.0.0

## 5.0.0

### Major Changes

- c50b75a: Refactor: move extractor/generator types and pipeline stages from `@mochi-css/builder` to `@mochi-css/plugins`; move `styledIdPlugin` from `@mochi-css/config` to `@mochi-css/plugins`; move `OnDiagnostic` to `@mochi-css/core`.

    **Breaking changes:**
    - `StyleExtractor`, `StyleGenerator`, and all pipeline stage exports (`ImportSpecStage`, `DerivedExtractorStage`, `StyleExprStage`, `BindingStage`, `CrossFileDerivedStage` and their factory/symbol counterparts) moved from `@mochi-css/builder` to `@mochi-css/plugins`
    - `extractRelevantSymbols` moved from `@mochi-css/builder` to `@mochi-css/plugins`
    - `styledIdPlugin` moved from `@mochi-css/config` to `@mochi-css/plugins`
    - `OnDiagnostic` moved from `@mochi-css/builder` to `@mochi-css/core`
    - `ProjectIndex` removed from `@mochi-css/builder`; replaced by `StageRunner`
    - `AstPostProcessor` and `EmitHook` callback signatures changed: first argument is now `StageRunner` instead of `ProjectIndex`
    - `createDefaultStages` / `defaultStages` removed from `@mochi-css/builder`
    - `CacheRegistry` type split into `CacheRegistry`, `FileCache`, `FileInput`, `ProjectCache` in `@mochi-css/builder`

    See the v4 → v5 migration guide for details.

### Patch Changes

- Updated dependencies [c50b75a]
    - @mochi-css/core@5.0.0

## 4.0.1

### Patch Changes

- 1a06756: Fix Windows path handling and Next.js/Vite integration issues.

    **Posix paths internally (`@mochi-css/builder`):** All internal paths now use forward slashes regardless of platform. A new `path` utility (exported from the package) wraps Node's system path operations and normalizes output to forward slashes; `fromSystemPath`/`toSystemPath` convert at filesystem boundaries. `findAllFiles` accepts and returns posix paths; `parseFile` converts to system path only for the `fs.readFile` call. This eliminates silent CSS injection failures on Windows caused by mixed path separators in `Module.filePath`, manifest keys, and virtual module IDs.

    **Dev mode deadlock (`@mochi-css/next`, `@mochi-css/postcss`):** When `withMochi()` starts its file watcher it sets a process-level flag. The PostCSS plugin now checks this flag and skips its own build entirely, emitting a one-time warning instead. Previously both ran `collectMochiCss()` concurrently via separate `RolldownBundler` instances, deadlocking on Windows.

    **Production double-build (`@mochi-css/next`):** `withMochi()` now adds a webpack `beforeRun` plugin that runs a one-shot CSS build before webpack starts. Previously the PostCSS plugin raced with the webpack loader on first build, leaving `.mochi/manifest.json` missing and requiring a second `next build`.

    **Global CSS injection (`@mochi-css/next`, `@mochi-css/vite`):** The webpack loader and Vite transform hook now unconditionally inject the global CSS import when one is present, regardless of whether the file has per-file CSS. Previously, files with no per-file entry skipped global injection entirely when `splitCss: false`.

    **Tsuki nextjs preset (`@mochi-css/tsuki`):** The `nextjs` preset no longer registers `@mochi-css/postcss`. The `withMochi()` watcher (dev) and `beforeRun` pre-build (prod) cover all CSS needs for Next.js without PostCSS. Both the `vite` and `nextjs` presets now also append `.mochi` to `.gitignore`. `createMochiConfigModule` accepts a `splitCss` option; the `nextjs` preset passes `splitCss: true` by default.

## 4.0.0

### Major Changes

- ee02bb1: ## Breaking changes (`@mochi-css/builder`)

    ### `BuilderOptions.extractors` removed

    The `extractors` field has been removed from `BuilderOptions`. Extractor configuration is now done through the plugin system via `stages`. Use `createExtractorsPlugin` from `@mochi-css/plugins` and wire the result through a `FullContext`:

    **Before:**

    ```typescript
    new Builder({ roots, extractors: defaultExtractors, bundler, runner })
    ```

    **After:**

    ```typescript
    import { createExtractorsPlugin } from "@mochi-css/plugins"
    import { FullContext } from "@mochi-css/config"

    const ctx = new FullContext(onDiagnostic)
    createExtractorsPlugin(defaultExtractors).onLoad(ctx)

    new Builder({
        roots,
        stages: [...ctx.stages.getAll()],
        bundler,
        runner,
        sourceTransforms: [...ctx.sourceTransforms.getAll()],
        emitHooks: [...ctx.emitHooks.getAll()],
        cleanup: () => ctx.cleanup.runAll(),
    })
    ```

    ### `BuilderOptions.astPostProcessors` renamed to `sourceTransforms`

    The `astPostProcessors` option has been renamed to `sourceTransforms` to better reflect its role.

    ### `AnalysisContext` has new required fields

    `AnalysisContext` now has `evaluator`, `emitChunk`, and `markForEval`. Code that manually constructs an `AnalysisContext` (typically tests or custom tooling) must add these fields:

    **Before:**

    ```typescript
    const ctx: AnalysisContext = { onDiagnostic }
    ```

    **After:**

    ```typescript
    const ctx: AnalysisContext = {
        onDiagnostic,
        evaluator,
        emitChunk: () => {},
        markForEval: () => {},
    }
    ```

    ### `FileInfo.extractedCallExpressions` is now required

    `FileInfo` now has a required `extractedCallExpressions: Map<StyleExtractor, SWC.CallExpression[]>` field. Code that manually constructs `FileInfo` objects must add this field.

    ***

    ## New features (`@mochi-css/builder`)

    ### `stages` — analysis pipeline configuration

    `BuilderOptions` now accepts `stages: StageDefinition[]`. Stages carry extractor configuration through the analysis pipeline. Populate via `createExtractorsPlugin(...).onLoad(ctx)` and pass `ctx.stages.getAll()`.

    ### `sourceTransforms`, `preEvalTransforms`, `postEvalTransforms`

    Three new transform hooks control different phases of the pipeline:
    - **`sourceTransforms`** — run after analysis on the canonical AST index. Mutations persist and are visible to `postEvalTransforms`.
    - **`preEvalTransforms`** — run on a deep copy of the ASTs before evaluation. Mutations do NOT persist.
    - **`postEvalTransforms`** — run after code execution. The evaluator is populated — use `context.evaluator.getTrackedValue()` to read runtime values.

    ### `emitHooks` and `emitDir`

    `emitHooks: EmitHook[]` run after `postEvalTransforms`. Call `context.emitChunk(path, content)` to write files to `emitDir`. Files no longer emitted are automatically deleted (tracked via `.mochi-emit.json`).

    ```typescript
    export type EmitHook = (index: ProjectIndex, context: AnalysisContext) => void | Promise<void>
    ```

    ### `context.markForEval`

    `AnalysisContext.markForEval(filePath, expression)` includes an expression in the eval bundle for a given file, tracing its identifier dependencies automatically. Combine with `evaluator.valueWithTracking(expr)` to read back the runtime value in a `postEvalTransforms` handler.

    ### `StyleGenerator.getArgReplacements` (optional)

    Generators may now implement `getArgReplacements(): Array<{ source: string; expression: SWC.Expression }>`. After `generateStyles()`, the builder substitutes these back into the source AST — enabling compile-time replacement of runtime style object arguments.

    ### `cleanup`

    `BuilderOptions.cleanup` is called once at the end of each build to release caches built up during the pipeline.

    ***

    ## Type improvement (`@mochi-css/react`)

    ### `MochiCSS<V[K]>` in `styled()` spread params

    The variadic spread params of `styled()` now use `MochiCSS<V[K]>` instead of bare `MochiCSS`, preserving variant type information when a typed `MochiCSS` instance is passed as a base style.

## 3.0.0

### Major Changes

- cc1b53a: # Introduced shared config concept and plugins.

    Old setup with next, vite and postcss plugins may not work and need to be checked after upgrading to v3.
    If unsure, remove Mochi-CSS from your build tools and run tsuki to ensure your setup is correct.

    Now you can hook into two stages of style generation pipeline:
    - source pre-processing via `sourceTransform`
    - ast post-processing via `analysisTransform`

    This is only the first step of making the pipeline more flexible.

### Patch Changes

- Updated dependencies [a674152]
    - @mochi-css/vanilla@3.0.0

## 2.1.0

### Minor Changes

- 45659fd: `rootDir: string` has been replaced with `roots: RootEntry[]` where
  `RootEntry = string | { path: string; package: string }`. This enables:
    - Multiple source roots scanned in a single build
    - Named roots that map a package name to a local source directory,
      so cross-package imports resolve correctly in monorepos

    Migration: replace `rootDir: "src"` with `roots: ["src"]`.

    Also adds `isMochiCSS(value)` type guard to `@mochi-css/vanilla`.

    `@mochi-css/tsuki` now supports non-interactive mode via `--no-interactive`
    and preset selection via `--preset <vite|nextjs|lib>`, with additional flags
    `--postcss`, `--vite`, and `--next` for specifying config paths without prompts.
    Useful for scripted or CI setup.

### Patch Changes

- Updated dependencies [45659fd]
    - @mochi-css/vanilla@2.1.0

## 2.0.1

### Patch Changes

- adccaca: Changed release process
- Updated dependencies [adccaca]
    - @mochi-css/vanilla@2.0.1

## 2.0.0

### Patch Changes

- Updated dependencies [383e43f]
    - @mochi-css/vanilla@2.0.0

## 1.1.0

### Minor Changes

- b453f9c: Add derived extractor support.
  `StyleExtractor` now accepts an optional `derivedExtractors` map, enabling extractors that return child extractors (e.g. a `createTheme()` that yields a scoped `css` function).
  Return values must be destructured with an object pattern; cross-file derived extractors are discovered automatically.
- 6063c7d: Implemented globalCss function

### Patch Changes

- Updated dependencies [6063c7d]
    - @mochi-css/vanilla@1.1.0

## 1.0.1

### Patch Changes

- @mochi-css/vanilla@1.0.1

## 1.0.0

### Major Changes

- ba15ebe: Refactored builder & implemented tsuki

### Minor Changes

- 82f71b2: Implemented treeshaking and added vite & next plugins

### Patch Changes

- Updated dependencies [ba15ebe]
- Updated dependencies [742b4b2]
    - @mochi-css/vanilla@1.0.0

## 0.1.0

### Minor Changes

- 7aa4d94: Made builder more modular and implemented cross-file usage
- 2f7deed: Expanded tests and implemented nested selectors & media queries

### Patch Changes

- 7aa4d94: Improved documentation
- Updated dependencies [7aa4d94]
- Updated dependencies [7aa4d94]
- Updated dependencies [2f7deed]
    - @mochi-css/vanilla@0.1.0

## 0.0.3

### Patch Changes

- b20f84f: Updated CI
- Updated dependencies [b20f84f]
    - @mochi-css/vanilla@0.0.3

## 0.0.2

### Patch Changes

- 0b663d9: Added simple test and improved CI
- Updated dependencies [0b663d9]
    - @mochi-css/vanilla@0.0.2
