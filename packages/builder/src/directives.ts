import { parseAst } from "rolldown/parseAst"

/**
 * Helpers for inserting generated code at the top of a module without breaking its directive
 * prologue. Directives (`"use client"`, `"use server"`, `"use strict"`, ...) only take effect
 * when they are the first statements of the file, so anything injected "at the top" has to go
 * after them (and after a leading `#!` hashbang).
 */

function langFor(filePath: string): "js" | "jsx" | "ts" | "tsx" {
    if (filePath.endsWith(".tsx")) return "tsx"
    if (/\.[mc]?ts$/.test(filePath)) return "ts"
    // Plain `.js` files may still contain JSX (common in React projects).
    return "jsx"
}

/**
 * Find the end of the hashbang + directive prologue of `code`: the index right after the last
 * directive (including its `;`), or after the hashbang, or 0 when there is neither. Also 0 when
 * `code` can't be parsed; the bundler reports the syntax error itself.
 */
export function findDirectivePrologueEnd(code: string, filePath: string): number {
    let program: ReturnType<typeof parseAst>
    try {
        program = parseAst(code, { lang: langFor(filePath) })
    } catch {
        return 0
    }

    let end = program.hashbang?.end ?? 0
    for (const statement of program.body) {
        if (statement.type !== "ExpressionStatement" || typeof statement.directive !== "string") break
        end = statement.end
    }
    return end
}

export type InsertAfterDirectivesResult = {
    code: string
    /** Number of generated lines before the inserted ones (0 when inserted at the very top). */
    insertedAtLine: number
    /** Number of whole lines inserted; lines after `insertedAtLine` are shifted down by this much. */
    insertedLines: number
}

/**
 * Insert `lines` at the top of `code`, but after its hashbang and directive prologue.
 *
 * The lines are placed right after the line holding the last directive, so no existing line is
 * split and a sourcemap only needs its lines from `insertedAtLine` on shifted down by
 * `insertedLines` (see {@link offsetSourcemapLines}). In the rare case where more code shares
 * that line, the lines are instead joined onto it after the directive, inserting no line breaks.
 */
export function insertAfterDirectives(code: string, lines: string[], filePath: string): InsertAfterDirectivesResult {
    if (lines.length === 0) return { code, insertedAtLine: 0, insertedLines: 0 }

    const prologueEnd = findDirectivePrologueEnd(code, filePath)
    if (prologueEnd === 0) {
        return { code: [...lines, code].join("\n"), insertedAtLine: 0, insertedLines: lines.length }
    }

    const insertedAtLine = code.slice(0, prologueEnd).split("\n").length
    const lineBreak = code.indexOf("\n", prologueEnd)
    const restOfLine = code.slice(prologueEnd, lineBreak === -1 ? code.length : lineBreak).trim()

    // Only whitespace or a line comment after the directive: start the imports on the next line.
    if (restOfLine === "" || restOfLine.startsWith("//")) {
        if (lineBreak === -1) {
            return { code: [code, ...lines].join("\n"), insertedAtLine, insertedLines: lines.length }
        }
        const at = lineBreak + 1
        return {
            code: code.slice(0, at) + lines.map((line) => line + "\n").join("") + code.slice(at),
            insertedAtLine,
            insertedLines: lines.length,
        }
    }

    return {
        code: code.slice(0, prologueEnd) + " " + lines.join(" ") + code.slice(prologueEnd),
        insertedAtLine,
        insertedLines: 0,
    }
}
