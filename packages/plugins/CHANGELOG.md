# @mochi-css/plugins

## 7.3.2

### Patch Changes

- c6221d5: Targeting another component in a nested selector (``[`&:hover ${Icon}`]``) now works when `styled` comes from `createStitches()` in the same file. Extraction used to run `Icon`'s `styled()` call before `styled` was assigned, so the file failed with `styled is not a function` (or `Cannot access 'styled' before initialization`), its styles were dropped, and files importing `Icon` got `undefined` in place of its selector.
- db46439: Targeting a component from another file in a nested selector (``[`&:hover ${Icon}`]``) now works when that file exports it with `export { Icon }`, `export { Icon as Glyph }`, `export { Icon as default }` or `export default Icon`. Extraction used to drop those export statements, so the importing file failed with `Icon is not defined` and lost its styles. Default imports also resolved by their local name instead of `default`, so `import Glyph from "./icon"` never found `Icon`.
- 0dd0fcf: Styles can now read values through a namespace import, such as ``[`&:hover ${ui.Icon}`]`` or `color: tokens.red` after `import * as ui from "./icon"`. Extraction used to ignore namespace imports, so the file failed with `ui is not defined` and lost its styles. `BindingDeclarator` in `@mochi-css/builder` now allows an `ImportNamespaceSpecifier`.
- Updated dependencies [0dd0fcf]
    - @mochi-css/builder@8.2.1
    - @mochi-css/config@8.1.2

## 7.3.1

### Patch Changes

- 430746a: Injected imports are now inserted after file directives (`"use client"`, `"use server"`, ...) instead of before them

    The Vite plugin now runs CSS rebuilds one at a time, so a slow rebuild of an older save can no longer overwrite the CSS of a newer one during HMR

- Updated dependencies [430746a]
    - @mochi-css/builder@8.2.0
    - @mochi-css/config@8.1.1

## 7.3.0

### Minor Changes

- 9f143ea: New `assetExtensions` option in `mochi.config.ts` adds file extensions that count as assets, on top of the built-in stylesheet, image, font, data and media types: `defineConfig({ assetExtensions: ["glsl", "riv"] })`. Local imports of those files aren't reported when they can't be resolved as modules. Builder exposes it as `BuilderOptions.assetExtensions` and `StageContext.assetExtensions`, and plugins' `isAssetImport` takes the extra list as a second argument.

### Patch Changes

- b5c3e35: No more `Cannot resolve local import` warnings for local imports of stylesheets, images, fonts, data files and other assets (such as `import "./styles.css"`), or for imports with a bundler query like `?url` or `?raw`. They hold no styles to extract. A missing script module, including one with a dotted name like `./Button.styles`, still warns.
- Updated dependencies [9f143ea]
    - @mochi-css/config@8.1.0
    - @mochi-css/builder@8.1.0

## 7.2.2

### Patch Changes

- 2d1a844: Values returned by `keyframes()` and `css()` keep their methods while styles are extracted, so they work inside other styles: `` animation: `${pulse} 1s` `` gets the keyframes name and ``[`${box} &`]`` gets the class selector. Previously the extraction copied them into plain objects, which produced `[object Object]` in the CSS.

## 7.2.1

### Patch Changes

- faa2080: Remove re-exports of omitted modules from the CSS extraction graph, including empty nested barrels. Mixed workspace barrels can now export styled components alongside ordinary React components and helpers without extraction bundle resolution failures. Application exports remain intact.

## 7.2.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [c767356]
- Updated dependencies [c767356]
    - @mochi-css/builder@8.0.0
    - @mochi-css/config@8.0.0

## 7.1.4

### Patch Changes

- Updated dependencies [3ddc344]
    - @mochi-css/builder@7.2.1
    - @mochi-css/config@7.1.2

## 7.1.3

### Patch Changes

- Updated dependencies [55a7261]
    - @mochi-css/builder@7.2.0
    - @mochi-css/config@7.1.1

## 7.1.2

### Patch Changes

- Updated dependencies [fa6f315]
    - @mochi-css/config@7.1.0

## 7.1.1

### Patch Changes

- fd02519: Fix `createClassRemapPlugin` remapping user-authored class names. It now only remaps mochi-generated internal class names (those tracked in `classNameLiterals`), leaving raw selectors like `.ProseMirror` in `& .ProseMirror` untouched so users can target them.

## 7.1.0

### Minor Changes

- b9b7d73: Add `createClassRemapPlugin()`: a standalone MochiPlugin that remaps CSS class names to a shorter file-hash-prefix + sequential-index scheme, improving gzip compression. Adds `postProcessHooks` pipeline phase to Builder (runs after emitHooks with access to mutable CSS ASTs and JS file ASTs). Adds `emitCssAst()` to `AnalysisContext` for deferred CSS serialization. Adds `generateCssAst()`, `emitCssChunks()`, and `getIdentifierLiterals()` to `StyleGenerator`; `generateStyles()` is now concrete with a default that serializes from `generateCssAst()`. `createClassRemapPlugin` now accepts an optional `ClassRemapOptions` argument with a `remapFn` callback to override the default naming scheme. Introduces `generatorsStageDef` analysis stage: generators are now exposed via the stage runner rather than the `createExtractorsPlugin` return value; `createClassRemapPlugin` no longer takes an `extractorsPlugin` argument.

### Patch Changes

- Updated dependencies [b9b7d73]
    - @mochi-css/builder@7.1.0

## 7.0.1

### Patch Changes

- 0c02ce2: Replace `instanceof StyleGenerator` with a duck-type check in `wrapGenerator`. The `instanceof` check fails after object spread across VM context boundaries; the duck-type check is robust to that.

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

### Minor Changes

- 867321a: Add zero-runtime substitution: `css()`, `keyframes()`, and `globalCss()` call sites are replaced at build time with pre-computed values, eliminating all runtime style object construction overhead.

    **`@mochi-css/plugins`**
    - `StyleGenerator.getArgReplacements()` removed — implement `extractSubstitution(): SWC.Expression | null` and set substitution state inside `collectArgs()` instead
    - New optional field on `StyleExtractor`: `substitution?: { importName?, importPath?, mode: "full" | "args" }` — enables AST replacement of the original call site
    - New default method on `StyleGenerator`: `extractSubstitution(): SWC.Expression | null` — returns `null` by default
    - New hook on `PluginContext`: `postEvalTransforms` — registers `AstPostProcessor` hooks that run after evaluation, before emit; `context.emitModifiedSource(filePath, code)` writes transformed source back
    - `Builder.collectStylesFromModules` return type is now `{ chunks: Map<string, Set<string>>; modifiedSources: Map<string, string> }` (was `Map<string, Set<string>>`)

    **`@mochi-css/vanilla`**
    - `css()` call sites are substituted with `_mochiPrebuilt(classNames, variantClassNames, defaultVariants)` at build time
    - `keyframes()` call sites are substituted with the animation name string literal at build time
    - `globalCss()` call sites are substituted with `void 0` at build time
    - New export `_mochiPrebuilt` — used by the build pipeline; not intended for direct use

    **`@mochi-css/vanilla-react`**
    - `styled()` call sites are substituted with `styled(target, _mochiPrebuilt(...))` at build time; the runtime `styled()` function detects the pre-built instance and skips redundant `css()` construction

### Patch Changes

- Updated dependencies [867321a]
    - @mochi-css/builder@7.0.0
    - @mochi-css/config@7.0.0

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
- Updated dependencies [2bec524]
- Updated dependencies [2bec524]
    - @mochi-css/builder@6.0.0
    - @mochi-css/config@6.0.0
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
    - @mochi-css/builder@5.0.0
    - @mochi-css/config@5.0.0
    - @mochi-css/core@5.0.0

## 4.0.0

### Major Changes

- 71b74a6: Align all packages to v4.

### Patch Changes

- Updated dependencies [71b74a6]
    - @mochi-css/config@4.0.0

## 3.1.0

### Minor Changes

- 7256944: ## New package: `@mochi-css/plugins`

    Introduces `@mochi-css/plugins` as the home for `createExtractorsPlugin` and the plugin utilities layer.

    ### `createExtractorsPlugin(extractors)`

    Packages a list of `StyleExtractor` instances as a `MochiPlugin`. When loaded via `plugin.onLoad(ctx)`, it registers the analysis stages, source transform (sets up per-build generators), and emit hook (calls `generateStyles()`, emits CSS via `context.emitChunk()`, applies AST arg replacements).

    ```typescript
    import { createExtractorsPlugin } from "@mochi-css/plugins"
    import { defaultExtractors } from "@mochi-css/builder"

    const plugin = createExtractorsPlugin(defaultExtractors)
    ```

    ### `PluginContextCollector`

    A lightweight `PluginContext` implementation that collects hooks into arrays — useful for unit-testing plugins or building minimal integrations without the full `FullContext` from `@mochi-css/config`.

    ```typescript
    import { PluginContextCollector } from "@mochi-css/plugins"

    const collector = new PluginContextCollector(onDiagnostic)
    plugin.onLoad(collector)
    // collector.getStages(), collector.getSourceTransforms(), etc.
    ```

    ***

    ## New features (`@mochi-css/config`)

    ### `MochiPlugin.onLoad`

    `MochiPlugin` now supports an `onLoad(context: PluginContext)` hook called after config resolution. Use it to register stages, source transforms, emit hooks, and cleanup functions.

    ```typescript
    export const myPlugin: MochiPlugin = {
        name: "my-plugin",
        onLoad(context) {
            context.emitHooks.register(async (_index, ctx) => {
                ctx.emitChunk("output.txt", "generated")
            })
        },
    }
    ```

    ### `PluginContext` interface and `FullContext` class

    `PluginContext` is the context object passed to `onLoad`. `FullContext` is the concrete implementation used by integrations (Vite, PostCSS, Next.js). Its fields — `stages`, `sourceTransforms`, `emitHooks`, `cleanup`, `filePreProcess` — map directly to `BuilderOptions`.

    ```typescript
    import { FullContext } from "@mochi-css/config"

    const ctx = new FullContext(onDiagnostic)
    for (const plugin of plugins) plugin.onLoad?.(ctx)

    new Builder({
        stages: [...ctx.stages.getAll()],
        sourceTransforms: [...ctx.sourceTransforms.getAll()],
        emitHooks: [...ctx.emitHooks.getAll()],
        cleanup: () => ctx.cleanup.runAll(),
        // ...
    })
    ```

    ### `styledIdPlugin(extractors)`

    A new built-in `MochiPlugin` that injects stable `s-` class IDs into every `styled()` call matched by the given extractors. IDs are derived from the source file path and variable name, ensuring they remain stable across incremental builds.

    Registers two hooks:
    - `filePreProcess` — text-level injection for runtime source (used by Vite/Next `transform` hooks)
    - `sourceTransforms` — AST-level injection for CSS extraction

    Idempotent — calls that already carry an `s-` ID are skipped.

    ***

    ## New package: `@mochi-css/vanilla-react`

    Introduces `@mochi-css/vanilla-react` — a thin package combining `@mochi-css/vanilla` styled components with a config entry point (`@mochi-css/vanilla-react/config`) that pre-wires the `styled` extractor and `styledIdPlugin`.

    ```typescript
    // mochi.config.ts
    import { defineConfig } from "@mochi-css/vanilla-react/config"

    export default defineConfig({
        roots: ["src"],
        splitCss: true,
    })
    ```

### Patch Changes

- Updated dependencies [ee02bb1]
- Updated dependencies [7256944]
    - @mochi-css/builder@4.0.0
    - @mochi-css/config@3.1.0
