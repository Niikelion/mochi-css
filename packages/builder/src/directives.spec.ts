import { describe, it, expect } from "vitest"
import { findDirectivePrologueEnd, insertAfterDirectives } from "@/directives"

const imports = [`import "a.css";`, `import "b.css";`]

describe("findDirectivePrologueEnd", () => {
    it.each([
        ["no directives", "const x = 1", 0],
        ["a double-quoted directive", `"use client";\nconst x = 1`, 13],
        ["a single-quoted directive", `'use client'\nconst x = 1`, 12],
        ["several directives", `"use client";\n'use strict'\nx()`, 26],
        ["directives after comments", `// header\n/* doc */\n"use client";\nx()`, 33],
        ["a hashbang", "#!/usr/bin/env node\nx()", 19],
        ["a hashbang and a directive", `#!/usr/bin/env node\n"use strict";\nx()`, 33],
        ["a string that continues as an expression", `"use client".length\nx()`, 0],
        ["a string continued on the next line", `"use client"\n.length`, 0],
        ["a string followed by `in`", `"a"\nin obj`, 0],
        ["a directive followed by an import", `"use client"\nimport x from "x"`, 12],
        ["a string after a statement", `const x = 1\n"use client"`, 0],
    ])("handles %s", (_, code, end) => {
        expect(findDirectivePrologueEnd(code)).toBe(end)
    })
})

describe("insertAfterDirectives", () => {
    it("prepends to a file without directives", () => {
        expect(insertAfterDirectives("const x = 1", imports)).toEqual({
            code: `import "a.css";\nimport "b.css";\nconst x = 1`,
            insertedAtLine: 0,
            insertedLines: 2,
        })
    })

    it("inserts after a `use client` directive", () => {
        expect(insertAfterDirectives(`"use client";\nconst x = 1`, imports)).toEqual({
            code: `"use client";\nimport "a.css";\nimport "b.css";\nconst x = 1`,
            insertedAtLine: 1,
            insertedLines: 2,
        })
    })

    it("inserts after the last of several directives and leading comments", () => {
        const result = insertAfterDirectives(`// header\n"use client"\n"use strict" // why\n\nx()`, imports)
        expect(result.code).toBe(
            `// header\n"use client"\n"use strict" // why\nimport "a.css";\nimport "b.css";\n\nx()`,
        )
        expect(result.insertedAtLine).toBe(3)
    })

    it("keeps CRLF line endings intact", () => {
        expect(insertAfterDirectives(`"use client";\r\nx()`, [`import "a.css";`]).code).toBe(
            `"use client";\r\nimport "a.css";\nx()`,
        )
    })

    it("appends when the file is only directives", () => {
        expect(insertAfterDirectives(`"use client";`, imports)).toEqual({
            code: `"use client";\nimport "a.css";\nimport "b.css";`,
            insertedAtLine: 1,
            insertedLines: 2,
        })
    })

    it("stays on the directive's line when code follows it there", () => {
        expect(insertAfterDirectives(`"use client"; const x = 1\nx`, imports)).toEqual({
            code: `"use client"; import "a.css"; import "b.css"; const x = 1\nx`,
            insertedAtLine: 1,
            insertedLines: 0,
        })
    })

    it("does not insert inside a multi-line comment after the directive", () => {
        const result = insertAfterDirectives(`"use client"; /* a\nb */ x()`, [`import "a.css";`])
        expect(result.code).toBe(`"use client"; import "a.css"; /* a\nb */ x()`)
    })

    it("is a no-op without lines", () => {
        expect(insertAfterDirectives(`"use client";\nx()`, [])).toEqual({
            code: `"use client";\nx()`,
            insertedAtLine: 0,
            insertedLines: 0,
        })
    })
})
