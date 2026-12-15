# @mochi-css/tsuki

## 7.2.17

### Patch Changes

- c6221d5: Targeting another component in a nested selector (``[`&:hover ${Icon}`]``) now works when `styled` comes from `createStitches()` in the same file. Extraction used to run `Icon`'s `styled()` call before `styled` was assigned, so the file failed with `styled is not a function` (or `Cannot access 'styled' before initialization`), its styles were dropped, and files importing `Icon` got `undefined` in place of its selector.

## 7.2.16

### Patch Changes

- 430746a: Injected imports are now inserted after file directives (`"use client"`, `"use server"`, ...) instead of before them

    The Vite plugin now runs CSS rebuilds one at a time, so a slow rebuild of an older save can no longer overwrite the CSS of a newer one during HMR

## 7.2.15

### Patch Changes

- 5d56d84: Fixed properties that accept unitless numeric values appending units regardless

## 7.2.14

### Patch Changes

- 9f143ea: New `assetExtensions` option in `mochi.config.ts` adds file extensions that count as assets, on top of the built-in stylesheet, image, font, data and media types: `defineConfig({ assetExtensions: ["glsl", "riv"] })`. Local imports of those files aren't reported when they can't be resolved as modules. Builder exposes it as `BuilderOptions.assetExtensions` and `StageContext.assetExtensions`, and plugins' `isAssetImport` takes the extra list as a second argument.
- b5c3e35: No more `Cannot resolve local import` warnings for local imports of stylesheets, images, fonts, data files and other assets (such as `import "./styles.css"`), or for imports with a bundler query like `?url` or `?raw`. They hold no styles to extract. A missing script module, including one with a dotted name like `./Button.styles`, still warns.

## 7.2.13

### Patch Changes

- 0c8d6e9: `styled(OtherComponent, ...)` overrides now win over the component's own styles when the two live in different files. Each file's CSS import was prepended, so it loaded before the CSS of the modules the file imports and lost on equal specificity; it now comes after the file's code (imports are hoisted, so it still loads). The global CSS import stays first.

## 7.2.12

### Patch Changes

- 2d1a844: Values returned by `keyframes()` and `css()` keep their methods while styles are extracted, so they work inside other styles: `` animation: `${pulse} 1s` `` gets the keyframes name and ``[`${box} &`]`` gets the class selector. Previously the extraction copied them into plain objects, which produced `[object Object]` in the CSS.

## 7.2.11

### Patch Changes

- 35a4c3d: Keep variant types when `css()` or `styled()` receives several styles and some of them have no `variants`. Previously one plain style, such as `styled("p", tones, { margin: 0 })`, made TypeScript give up inferring the whole argument list, so variant props were missing (styled) or accepted any value (`css().variant()`).

## 7.2.10

### Patch Changes

- 9d23261: Install each Mochi-CSS package at the version released alongside tsuki instead of assuming they all share tsuki's major version, which asked for versions that don't exist (e.g. `@mochi-css/vite@^7.0.0`). When one install step fails, the others still run, and the error lists the commands to install what is missing.

## 7.2.9

### Patch Changes

- faa2080: Remove re-exports of omitted modules from the CSS extraction graph, including empty nested barrels. Mixed workspace barrels can now export styled components alongside ordinary React components and helpers without extraction bundle resolution failures. Application exports remain intact.

## 7.2.8

### Patch Changes

- a4c99e3: Support React 18.x alongside React 19.x, including ref forwarding through styled components in both major versions.

## 7.2.7

### Patch Changes

- e55f1c8: Infer boolean for variant options named "true" or "false", even when only one is defined. This allows boolean variables and either boolean default value for single-option variants.

## 7.2.6

### Patch Changes

- 142b6a6: Support Storybook 10 alongside Storybook 8 and 9 with the Vite builder. Resolve the global CSS preview annotation to an absolute ESM file path and avoid duplicate registration when Storybook discovers the preview export automatically.

## 7.2.5

### Patch Changes

- 5c7c7f2: Paginate parallel AutoFlow content using shared page boundaries and retain empty continuation slots and measured widths for columns, grids, and table cells.

## 7.2.4

### Patch Changes

- 19584d0: Add `@mochi-css/pdf`, a framework for authoring PDF documents as React components.

    Documents are built from `<Document>` and `<Page>`, which render as real fixed-size boxes styled
    through `@mochi-css/vanilla-react`. `<Document>` also emits the `@page` rule that sizes the printed
    sheet, so the preview, printing from the browser and exporting all produce the same result rather
    than three approximations of each other.

    `<AutoFlow>` flows content across as many pages as it needs instead of requiring one `<Page>` per
    page. Its content is laid out once in an off-screen probe page and measured against real browser
    layout, so the break points match what the exported PDF produces. Breaks are taken at the finest
    point the markup allows: a list or table split across pages is rewrapped so each page holds a real
    list or table rather than loose rows, and a paragraph too tall for one page breaks between its own
    line boxes and continues on the next without losing or repeating text, never stranding fewer than
    two lines on either side of the break. Content marked
    `break-inside: avoid` — directly or via the `<KeepTogether>` helper — is never split, and a node
    whose rendered DOM does not map onto its React children is left whole rather than split at a
    guessed boundary.

    `<Document>` takes `header` and `footer` slots that repeat on every page, either as fixed content or
    as a function receiving the page's number and the document's total. Running content takes its space
    from the page, so flowed content reflows into what is left rather than being drawn over.

    `@mochi-css/pdf/export` adds `renderToPdf`, which drives a page you already serve through headless
    Chromium, waiting for fonts and for pagination to settle before printing. `@mochi-css/pdf/vite` adds
    `mochiPdfPreview`, a dev-server plugin serving the document as a stack of page-shaped boxes that
    repaginates on hot reload. `playwright` and `vite` are optional peer dependencies, needed only by
    the entry point that uses them.

## 7.2.3

### Patch Changes

- 8ec7a2e: Fix styles going missing in dev for a file created while the server is running — most visibly when
  a component is moved or renamed into a folder that did not exist before.

    A newly created file is not in Vite's module graph yet, so `handleHotUpdate` never runs for it and
    the plugin only handled `delete` in `watchChange`. Nothing rebuilt the manifest, so the file was
    served without its CSS import and with its `css()` calls left unrewritten until some already-known
    file happened to change. `watchChange` now also handles `create` by re-collecting CSS.

    Rebuilding alone was not enough: a module Vite had already transformed against the stale manifest
    kept that cached output, so refetching it returned the same styleless result indefinitely. Modules
    whose extracted output changed during a rebuild are now invalidated by file path, which also closes
    a race where a file requested while a rebuild was still in flight stayed stale afterwards.

## 7.2.2

### Patch Changes

- 3d0a276: Fix `styled()` throwing (or silently producing broken class names) when called without Mochi's
  build-time rewrite having run — e.g. plain dev usage outside the extraction pipeline, tests,
  Storybook without extraction wired, or any raw style object reaching it before Mochi processes
  the file.

    `styled()` assumed its style-object argument was always a prebuilt `MochiCSS` instance (the
    shape Mochi's AST rewrite substitutes in for the fast/optimized path) and cast it directly,
    with no fallback for a plain style object. It now normalizes its arguments the same way
    `css()` (from `@mochi-css/vanilla`) and `@mochi-css/stitches`'s `runtimeStyled` already do:
    already-prebuilt `MochiCSS` instances take the fast path unchanged, and plain style objects get
    real class names computed at runtime via `CSSObject` — the same deterministic hashing the
    extraction pipeline itself uses. Both `css()` and `styled()` now work correctly with or without
    the optimized, rewritten call shape; Mochi's rewrite is purely a performance optimization, not a
    requirement for correctness.

## 7.2.1

### Patch Changes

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

## 7.2.0

### Minor Changes

- 519b0db: Add `@mochi-css/storybook` — a Storybook addon that integrates compile-time CSS extraction into Storybook's Vite builder (#38).

    Adding `"@mochi-css/storybook"` to `addons` in `.storybook/main.ts` is all that's needed:
    - `viteFinal` injects the `@mochi-css/vite` plugin (idempotently), so per-component styles are extracted and injected into stories, with HMR in dev.
    - `previewAnnotations` loads the plugin's `virtual:mochi-css/global.css` into the preview iframe so `globalCss()`/keyframes styles apply.
    - Works with any Mochi API (`@mochi-css/vanilla-react`, `@mochi-css/stitches`) since extraction is driven by `mochi.config.ts`.

    Targets Storybook's Vite builder; Webpack-builder support is not included yet.

    `@mochi-css/tsuki` can now wire this up automatically: the `vite` preset registers a Storybook
    module that prompts to add the mochi addon (or use `--storybook [path]` to force it), patching
    `.storybook/main.{ts,mts,js,mjs,cjs}` — handling `export default { ... }`, a `defineMain(...)`-wrapped
    config, and an identifier-exported config — or creating a sensible default when none exists.

## 7.1.8

### Patch Changes

- c288b58: Add `@mochi-css/bento` — layout primitives package with className generators (`@mochi-css/bento`) and React components (`@mochi-css/bento/react`).

    Primitives: `Box`, `Frame`, `Grid`, `Pile`, `Overlay`, `Spacer`, `Divider`, `Apply`. Built with the new `@mochi-css/rolldown` plugin using `externalCss: true` for library distribution.

    Add `@mochi-css/rolldown` — Rolldown/tsdown plugin that statically extracts Mochi CSS styles, replacing `@mochi-css/esbuild`. Supports virtual mode (runtime style injection) and external mode (library distribution).

    Update tsuki: replace the `esbuild` preset with a `tsdown` preset that generates `tsdown.config.mts` and installs `@mochi-css/rolldown`.

## 7.1.7

### Patch Changes

- 5524a8d: Add explicit class names that bypass auto-rename.

    `css()` and `styled()` now accept a `className` option in the style object:

    ```ts
    const Button = styled("button", { className: "my-button", color: "red" })
    ```

    When set, the class name is emitted verbatim in the extracted CSS and `ClassRemapPlugin`
    skips it during remapping, so the final output keeps the exact name. This enables interop
    with third-party libraries, stable test selectors, external CSS overrides, and theming
    systems that target known class names.

    Variant class names are still auto-generated — only the main block uses the explicit name.
    An explicit `className` takes priority over the stable id injected by `styledIdPlugin`.

## 7.1.6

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

## 7.1.5

### Patch Changes

- 55a7261: Emit sourcemaps for extracted source files.

    The extraction pipeline reprints each touched file from its mutated AST but previously
    returned the result with no sourcemap, so the chain back to the original source was severed
    at Mochi and everything downstream pointed at the reprinted intermediate.

    The builder now produces a sourcemap for every emitted source, composing the printer map with
    a map for the pre-parse `filePreProcess` string edit so positions trace all the way back to
    the original file. `collectMochiCss` returns these as `sourcemaps`, and the Vite `transform`
    and Next.js loader now forward them (offset for any injected CSS `import` lines) so dev tools
    map generated code to the real source. esbuild and full PostCSS plumbing are unchanged for now.

## 7.1.4

### Patch Changes

- fa6f315: Republish `@mochi-css/config` with the `postProcessHooks` API on `FullContext`. The API was added in PR #32 (the CSS AST post-process pipeline that backs `ClassRemapPlugin`) but `config` was never version-bumped, so the published `@mochi-css/config@7.0.0` tarball shipped without it. `@mochi-css/plugins@7.1.1` calls `ctx.postProcessHooks.register(...)` inside `onLoad`, so installing the published set crashed the Vite dev server at startup with `TypeError: Cannot read properties of undefined (reading 'register')`.

    Now that internal dependency ranges are pinned to exact versions, this bump propagates to every dependent (`plugins`, `vite`, `next`, `esbuild`, `postcss`, `stitches`, `vanilla`, `vanilla-react`), republishing a self-consistent set where the `postProcessHooks` producer and consumers agree. Fixes #36.

## 7.1.3

### Patch Changes

- a7e8e05: Republish the packages that depend on `@mochi-css/plugins` so they pick up the `ClassRemapPlugin` fix from `@mochi-css/plugins@7.1.1`. They were skipped in the previous release because internal dependency ranges used caret constraints that the patch bump still satisfied, so Changesets did not consider them changed. Internal dependency ranges are now pinned to exact versions so future dependency bumps always propagate to dependents.

## 7.1.2

### Patch Changes

- fd02519: Fix `createClassRemapPlugin` remapping user-authored class names. It now only remaps mochi-generated internal class names (those tracked in `classNameLiterals`), leaving raw selectors like `.ProseMirror` in `& .ProseMirror` untouched so users can target them.

## 7.1.1

### Patch Changes

- b9b7d73: Add `createClassRemapPlugin()`: a standalone MochiPlugin that remaps CSS class names to a shorter file-hash-prefix + sequential-index scheme, improving gzip compression. Adds `postProcessHooks` pipeline phase to Builder (runs after emitHooks with access to mutable CSS ASTs and JS file ASTs). Adds `emitCssAst()` to `AnalysisContext` for deferred CSS serialization. Adds `generateCssAst()`, `emitCssChunks()`, and `getIdentifierLiterals()` to `StyleGenerator`; `generateStyles()` is now concrete with a default that serializes from `generateCssAst()`. `createClassRemapPlugin` now accepts an optional `ClassRemapOptions` argument with a `remapFn` callback to override the default naming scheme. Introduces `generatorsStageDef` analysis stage: generators are now exposed via the stage runner rather than the `createExtractorsPlugin` return value; `createClassRemapPlugin` no longer takes an `extractorsPlugin` argument.

## 7.1.0

### Minor Changes

- e9b228d: Add `@mochi-css/esbuild` plugin for standalone library builds. Supports virtual CSS mode (default) and external CSS mode (`externalCss: true`) for distributing component libraries to Vite/Next.js consumers. Adds a matching `esbuild` preset to `tsuki`.

## 7.0.1

### Patch Changes

- 0c02ce2: Bump for suite package updates.
- 0c02ce2: Fix Turbopack production builds: loader now triggers `buildCssOnce` on demand when no manifest exists, so source transforms are applied even without a webpack `beforeRun` hook.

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

## 5.0.0

### Major Changes

- c50b75a: Sync tsuki to v5 alongside the rest of the mochi-css suite.

    `tsuki`'s `mochiPackage()` helper uses tsuki's own major version to compute the version range it installs (e.g. `@mochi-css/vanilla@^5.0.0`). Bumping tsuki to v5 ensures it installs the v5 suite packages.

## 4.0.2

### Patch Changes

- 1a06756: Fix Windows path handling and Next.js/Vite integration issues.

    **Posix paths internally (`@mochi-css/builder`):** All internal paths now use forward slashes regardless of platform. A new `path` utility (exported from the package) wraps Node's system path operations and normalizes output to forward slashes; `fromSystemPath`/`toSystemPath` convert at filesystem boundaries. `findAllFiles` accepts and returns posix paths; `parseFile` converts to system path only for the `fs.readFile` call. This eliminates silent CSS injection failures on Windows caused by mixed path separators in `Module.filePath`, manifest keys, and virtual module IDs.

    **Dev mode deadlock (`@mochi-css/next`, `@mochi-css/postcss`):** When `withMochi()` starts its file watcher it sets a process-level flag. The PostCSS plugin now checks this flag and skips its own build entirely, emitting a one-time warning instead. Previously both ran `collectMochiCss()` concurrently via separate `RolldownBundler` instances, deadlocking on Windows.

    **Production double-build (`@mochi-css/next`):** `withMochi()` now adds a webpack `beforeRun` plugin that runs a one-shot CSS build before webpack starts. Previously the PostCSS plugin raced with the webpack loader on first build, leaving `.mochi/manifest.json` missing and requiring a second `next build`.

    **Global CSS injection (`@mochi-css/next`, `@mochi-css/vite`):** The webpack loader and Vite transform hook now unconditionally inject the global CSS import when one is present, regardless of whether the file has per-file CSS. Previously, files with no per-file entry skipped global injection entirely when `splitCss: false`.

    **Tsuki nextjs preset (`@mochi-css/tsuki`):** The `nextjs` preset no longer registers `@mochi-css/postcss`. The `withMochi()` watcher (dev) and `beforeRun` pre-build (prod) cover all CSS needs for Next.js without PostCSS. Both the `vite` and `nextjs` presets now also append `.mochi` to `.gitignore`. `createMochiConfigModule` accepts a `splitCss` option; the `nextjs` preset passes `splitCss: true` by default.

## 4.0.1

### Patch Changes

- 842872d: Fix Next.js integration issues: path normalization on Windows, dev mode deadlock, and production double-build.

    **Path normalization (`@mochi-css/next`, `@mochi-css/postcss`):** Manifest keys for source files and sourcemods are now normalized to forward slashes when written. The webpack loader also normalizes `resourcePath` before manifest lookups. Previously, backslash paths on Windows caused CSS injection and source transforms (styledId `s-` class injection) to silently do nothing.

    **Dev mode deadlock (`@mochi-css/next`, `@mochi-css/postcss`):** When `withMochi()` starts its file watcher, it sets a process-level flag. The PostCSS plugin now checks this flag and skips its own build entirely, emitting a one-time warning instead. Previously, both ran `collectMochiCss()` concurrently via separate `RolldownBundler` instances, deadlocking on Windows.

    **Production double-build (`@mochi-css/next`):** `withMochi()` now adds a webpack `beforeRun` plugin that runs a one-shot CSS build before webpack starts processing files. Previously, the PostCSS plugin raced with the webpack loader on first build, leaving `.mochi/manifest.json` missing and requiring a second `next build` to get styles.

    **Tsuki nextjs preset (`@mochi-css/tsuki`):** The `nextjs` preset no longer registers `@mochi-css/postcss`. The `withMochi()` watcher (dev) and `beforeRun` pre-build (prod) together cover all CSS needs for Next.js without PostCSS.

- df6855e: Improve preset setup for Next.js and Vite projects.
    - `createGitignoreModule(entry)` appends a given entry to `.gitignore`, creating the file if it does not exist and skipping entries already present. Both the `vite` and `nextjs` presets register this module so the `.mochi` output directory is automatically excluded from version control.
    - `createMochiConfigModule` now accepts a `splitCss` option. When set, it is written into new `mochi.config.ts` files and patched into existing ones. The `nextjs` preset passes `splitCss: true` by default so per-file CSS injection works out of the box.

## 4.0.0

### Major Changes

- 71b74a6: Align all packages to v4.

## 3.0.0

### Major Changes

- a674152: Updated to reflect the changes to other packages.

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

## 2.0.1

### Patch Changes

- adccaca: Changed release process

## 2.0.0

### Minor Changes

- 3f5a2dc: Added presets for nextjs and vite

## 1.1.0

## 1.0.1

### Patch Changes

- 0be83bb: Fixed publishing to npm

## 1.0.0

### Major Changes

- ba15ebe: Refactored builder & implemented tsuki
