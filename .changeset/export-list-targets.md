---
"@mochi-css/plugins": patch
---

Targeting a component from another file in a nested selector (`` [`&:hover ${Icon}`] ``) now works when that file exports it with `export { Icon }`, `export { Icon as Glyph }`, `export { Icon as default }` or `export default Icon`. Extraction used to drop those export statements, so the importing file failed with `Icon is not defined` and lost its styles. Default imports also resolved by their local name instead of `default`, so `import Glyph from "./icon"` never found `Icon`.
