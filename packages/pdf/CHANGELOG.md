# @mochi-css/pdf

## 0.1.10

### Patch Changes

- @mochi-css/vanilla@13.0.1
- @mochi-css/vanilla-react@7.1.7

## 0.1.9

### Patch Changes

- @mochi-css/vanilla@13.0.0
- @mochi-css/vanilla-react@7.1.6

## 0.1.8

### Patch Changes

- Updated dependencies [5d56d84]
    - @mochi-css/vanilla@12.1.0
    - @mochi-css/vanilla-react@7.1.5

## 0.1.7

### Patch Changes

- @mochi-css/vanilla@12.0.0
- @mochi-css/vanilla-react@7.1.4

## 0.1.6

### Patch Changes

- @mochi-css/vanilla@11.0.4
- @mochi-css/vanilla-react@7.1.3

## 0.1.5

### Patch Changes

- Updated dependencies [35a4c3d]
    - @mochi-css/vanilla@11.0.3
    - @mochi-css/vanilla-react@7.1.2

## 0.1.4

### Patch Changes

- @mochi-css/vanilla@11.0.2
- @mochi-css/vanilla-react@7.1.1

## 0.1.3

### Patch Changes

- Updated dependencies [a4c99e3]
    - @mochi-css/vanilla-react@7.1.0

## 0.1.2

### Patch Changes

- Updated dependencies [e55f1c8]
    - @mochi-css/vanilla@11.0.1
    - @mochi-css/vanilla-react@7.0.10

## 0.1.1

### Patch Changes

- 5c7c7f2: Paginate parallel AutoFlow content using shared page boundaries and retain empty continuation slots and measured widths for columns, grids, and table cells.

## 0.1.0

### Minor Changes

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
