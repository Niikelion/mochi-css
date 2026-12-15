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
        expect(findDirectivePrologueEnd(code, "f.ts")).toBe(end)
    })

    it.each([
        ["TSX", "f.tsx", `"use client"\nconst f = <T,>(x: T) => <div>{x as string}</div>`],
        ["TS generics", "f.ts", `"use client"\nconst f = <T>(x: T) => x`],
        ["JSX in a .js file", "f.js", `"use client"\nexport const A = () => <div />`],
    ])("parses %s", (_, filePath, code) => {
        expect(findDirectivePrologueEnd(code, filePath)).toBe(12)
    })

    it("returns string indices when non-ASCII text precedes the directive", () => {
        expect(findDirectivePrologueEnd(`// héllo ✨\n"use client"\nx()`, "f.ts")).toBe(23)
    })

    it("does not treat a parenthesized string as a directive", () => {
        expect(findDirectivePrologueEnd(`("use client")\nx()`, "f.ts")).toBe(0)
    })

    it("falls back to the top of the file when the code does not parse", () => {
        expect(findDirectivePrologueEnd(`"use client"\nexport const box = css({\n`, "f.ts")).toBe(0)
    })
})

describe("insertAfterDirectives", () => {
    it("prepends to a file without directives", () => {
        expect(insertAfterDirectives("const x = 1", imports, "f.ts")).toEqual({
            code: `import "a.css";\nimport "b.css";\nconst x = 1`,
            insertedAtLine: 0,
            insertedLines: 2,
        })
    })

    it("inserts after a `use client` directive", () => {
        expect(insertAfterDirectives(`"use client";\nconst x = 1`, imports, "f.ts")).toEqual({
            code: `"use client";\nimport "a.css";\nimport "b.css";\nconst x = 1`,
            insertedAtLine: 1,
            insertedLines: 2,
        })
    })

    it("inserts after the last of several directives and leading comments", () => {
        const result = insertAfterDirectives(`// header\n"use client"\n"use strict" // why\n\nx()`, imports, "f.ts")
        expect(result.code).toBe(
            `// header\n"use client"\n"use strict" // why\nimport "a.css";\nimport "b.css";\n\nx()`,
        )
        expect(result.insertedAtLine).toBe(3)
    })

    it("keeps CRLF line endings intact", () => {
        expect(insertAfterDirectives(`"use client";\r\nx()`, [`import "a.css";`], "f.ts").code).toBe(
            `"use client";\r\nimport "a.css";\nx()`,
        )
    })

    it("appends when the file is only directives", () => {
        expect(insertAfterDirectives(`"use client";`, imports, "f.ts")).toEqual({
            code: `"use client";\nimport "a.css";\nimport "b.css";`,
            insertedAtLine: 1,
            insertedLines: 2,
        })
    })

    it("stays on the directive's line when code follows it there", () => {
        expect(insertAfterDirectives(`"use client"; const x = 1\nx`, imports, "f.ts")).toEqual({
            code: `"use client"; import "a.css"; import "b.css"; const x = 1\nx`,
            insertedAtLine: 1,
            insertedLines: 0,
        })
    })

    it("does not insert inside a multi-line comment after the directive", () => {
        const result = insertAfterDirectives(`"use client"; /* a\nb */ x()`, [`import "a.css";`], "f.ts")
        expect(result.code).toBe(`"use client"; import "a.css"; /* a\nb */ x()`)
    })

    it("is a no-op without lines", () => {
        expect(insertAfterDirectives(`"use client";\nx()`, [], "f.ts")).toEqual({
            code: `"use client";\nx()`,
            insertedAtLine: 0,
            insertedLines: 0,
        })
    })
})
