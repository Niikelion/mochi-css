# @mochi-css/storybook

## 0.3.4

### Patch Changes

- @mochi-css/vite@6.1.7

## 0.3.3

### Patch Changes

- Updated dependencies [430746a]
  - @mochi-css/vite@6.1.6

## 0.3.2

### Patch Changes

- @mochi-css/vite@6.1.5

## 0.3.1

### Patch Changes

- Updated dependencies [0c8d6e9]
  - @mochi-css/vite@6.1.4

## 0.3.0

### Minor Changes

- 142b6a6: Support Storybook 10 alongside Storybook 8 and 9 with the Vite builder. Resolve the global CSS preview annotation to an absolute ESM file path and avoid duplicate registration when Storybook discovers the preview export automatically.

## 0.2.2

### Patch Changes

- Updated dependencies [8ec7a2e]
  - @mochi-css/vite@6.1.3

## 0.2.1

### Patch Changes

- @mochi-css/vite@6.1.2

## 0.2.0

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
