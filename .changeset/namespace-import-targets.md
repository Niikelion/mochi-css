---
"@mochi-css/plugins": patch
"@mochi-css/builder": patch
---

Styles can now read values through a namespace import, such as `` [`&:hover ${ui.Icon}`] `` or `color: tokens.red` after `import * as ui from "./icon"`. Extraction used to ignore namespace imports, so the file failed with `ui is not defined` and lost its styles. `BindingDeclarator` in `@mochi-css/builder` now allows an `ImportNamespaceSpecifier`.
