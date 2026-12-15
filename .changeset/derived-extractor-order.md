---
"@mochi-css/plugins": patch
"@mochi-css/tsuki": patch
---

Targeting another component in a nested selector (`` [`&:hover ${Icon}`] ``) now works when `styled` comes from `createStitches()` in the same file. Extraction used to run `Icon`'s `styled()` call before `styled` was assigned, so the file failed with `styled is not a function` (or `Cannot access 'styled' before initialization`), its styles were dropped, and files importing `Icon` got `undefined` in place of its selector.
