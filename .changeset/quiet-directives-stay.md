---
"@mochi-css/builder": minor
"@mochi-css/plugins": patch
"@mochi-css/vite": patch
"@mochi-css/next": patch
"@mochi-css/rolldown": patch
"@mochi-css/tsuki": patch
---

Injected imports are now inserted after file directives (`"use client"`, `"use server"`, ...) instead of before them

The Vite plugin now runs CSS rebuilds one at a time, so a slow rebuild of an older save can no longer overwrite the CSS of a newer one during HMR
