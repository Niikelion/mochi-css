# @mochi-css/stitches

## 8.0.1

### Patch Changes

- Updated dependencies [c6221d5]
- Updated dependencies [db46439]
- Updated dependencies [0dd0fcf]
  - @mochi-css/plugins@7.3.2
  - @mochi-css/builder@8.2.1
  - @mochi-css/vanilla@13.0.1
  - @mochi-css/config@8.1.2

## 8.0.0

### Patch Changes

- Updated dependencies [430746a]
  - @mochi-css/builder@8.2.0
  - @mochi-css/plugins@7.3.1
  - @mochi-css/config@8.1.1
  - @mochi-css/vanilla@13.0.0

## 7.0.1

### Patch Changes

- Updated dependencies [5d56d84]
  - @mochi-css/vanilla@12.1.0

## 7.0.0

### Patch Changes

- Updated dependencies [9f143ea]
- Updated dependencies [b5c3e35]
  - @mochi-css/config@8.1.0
  - @mochi-css/builder@8.1.0
  - @mochi-css/plugins@7.3.0
  - @mochi-css/vanilla@12.0.0

## 6.0.4

### Patch Changes

- Updated dependencies [2d1a844]
  - @mochi-css/plugins@7.2.2
  - @mochi-css/vanilla@11.0.4

## 6.0.3

### Patch Changes

- 35a4c3d: Keep variant types when `css()` or `styled()` receives several styles and some of them have no `variants`. Previously one plain style, such as `styled("p", tones, { margin: 0 })`, made TypeScript give up inferring the whole argument list, so variant props were missing (styled) or accepted any value (`css().variant()`).
- Updated dependencies [35a4c3d]
  - @mochi-css/vanilla@11.0.3

## 6.0.2

### Patch Changes

- Updated dependencies [faa2080]
  - @mochi-css/plugins@7.2.1
  - @mochi-css/vanilla@11.0.2

## 6.0.1

### Patch Changes

- Updated dependencies [e55f1c8]
  - @mochi-css/vanilla@11.0.1

## 6.0.0

### Patch Changes

- Updated dependencies [c767356]
- Updated dependencies [c767356]
  - @mochi-css/builder@8.0.0
  - @mochi-css/config@8.0.0
  - @mochi-css/plugins@7.2.0
  - @mochi-css/vanilla@11.0.0

## 5.0.2

### Patch Changes

- Updated dependencies [5524a8d]
  - @mochi-css/vanilla@10.1.0

## 5.0.1

### Patch Changes

- Updated dependencies [3ddc344]
  - @mochi-css/builder@7.2.1
  - @mochi-css/config@7.1.2
  - @mochi-css/plugins@7.1.4
  - @mochi-css/vanilla@10.0.1

## 5.0.0

### Patch Changes

- Updated dependencies [55a7261]
  - @mochi-css/builder@7.2.0
  - @mochi-css/config@7.1.1
  - @mochi-css/plugins@7.1.3
  - @mochi-css/vanilla@10.0.0

## 4.0.0

### Patch Changes

- Updated dependencies [fa6f315]
  - @mochi-css/config@7.1.0
  - @mochi-css/plugins@7.1.2
  - @mochi-css/vanilla@9.0.0

## 3.0.1

### Patch Changes

- a7e8e05: Republish the packages that depend on `@mochi-css/plugins` so they pick up the `ClassRemapPlugin` fix from `@mochi-css/plugins@7.1.1`. They were skipped in the previous release because internal dependency ranges used caret constraints that the patch bump still satisfied, so Changesets did not consider them changed. Internal dependency ranges are now pinned to exact versions so future dependency bumps always propagate to dependents.
- Updated dependencies [a7e8e05]
  - @mochi-css/vanilla@8.0.1

## 3.0.0

### Patch Changes

- Updated dependencies [b9b7d73]
  - @mochi-css/builder@7.1.0
  - @mochi-css/plugins@7.1.0
  - @mochi-css/vanilla@8.0.0

## 2.0.1

### Patch Changes

- 0c02ce2: Fix keyframes animation name in `StitchesKeyframesGenerator`. `mockFunction` was returning a `MochiKeyframes` object which `wrapGenerator` spread into a plain object, losing `toString()`. Template literals then produced `[object Object]` instead of the keyframe name in generated CSS.
- Updated dependencies [0c02ce2]
- Updated dependencies [0c02ce2]
  - @mochi-css/plugins@7.0.1
  - @mochi-css/vanilla@7.0.1

## 2.0.0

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

### Patch Changes

- Updated dependencies [867321a]
- Updated dependencies [867321a]
  - @mochi-css/builder@7.0.0
  - @mochi-css/plugins@7.0.0
  - @mochi-css/config@7.0.0
  - @mochi-css/vanilla@7.0.0

## 1.0.0

### Major Changes

- 42c0476: Moved stitches build tooling into `@mochi-css/stitches/config` subpath. The separate `@mochi-css/stitches-builder` package has been removed.

  **`@mochi-css/stitches`**
  - New `./config` subpath export — replaces `@mochi-css/stitches-builder`
  - `stitchesPlugin`, `StitchesExtractor`, `createStitchesExtractor`, and all generator classes (`StitchesGenerator`, `StitchesCssGenerator`, `StitchesGlobalCssGenerator`, `StitchesKeyframesGenerator`, `StitchesCreateThemeGenerator`) are now exported from `@mochi-css/stitches/config`

  **`@mochi-css/stitches-builder`**
  - Package removed — import from `@mochi-css/stitches/config` instead

### Patch Changes

- Updated dependencies [2bec524]
- Updated dependencies [2bec524]
- Updated dependencies [2bec524]
  - @mochi-css/builder@6.0.0
  - @mochi-css/plugins@6.0.0
  - @mochi-css/vanilla@6.0.0
  - @mochi-css/config@6.0.0
  - @mochi-css/core@6.0.0

## 0.1.4

### Patch Changes

- Updated dependencies [c50b75a]
  - @mochi-css/vanilla@5.0.0

## 0.1.3

### Patch Changes

- @mochi-css/vanilla@5.0.0

## 0.1.2

### Patch Changes

- @mochi-css/vanilla@4.0.0

## 0.1.1

### Patch Changes

- c7c2adb: Bigfixes
- Updated dependencies [c7c2adb]
  - @mochi-css/vanilla@3.0.1

## 0.1.0

### Minor Changes

- 40fdf74: Created first iteration of stitches.js adapter.
