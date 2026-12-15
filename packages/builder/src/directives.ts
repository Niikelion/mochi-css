/**
 * Helpers for inserting generated code at the top of a module without breaking its directive
 * prologue. Directives (`"use client"`, `"use server"`, `"use strict"`, ...) only take effect
 * when they are the first statements of the file, so anything injected "at the top" has to go
 * after them (and after a leading `#!` hashbang).
 */

/** Characters that, after a string literal, mean it is part of a larger expression rather than a directive. */
const EXPRESSION_CONTINUATION = new Set([
    ".",
    "[",
    "(",
    "`",
    ",",
    "?",
    ":",
    "+",
    "-",
    "*",
    "/",
    "%",
    "<",
    ">",
    "=",
    "&",
    "|",
    "^",
    "!",
    "i",
])

function isHorizontalSpace(ch: string | undefined): boolean {
    return ch === " " || ch === "\t" || ch === "\v" || ch === "\f" || ch === "\uFEFF" || ch === "\u00A0"
}

function isLineBreak(ch: string | undefined): boolean {
    return ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029"
}

/**
 * Skip whitespace and comments starting at `pos`. With `sameLine`, stops at the first line break
 * (including one inside a block comment, in which case the comment start is returned).
 */
function skipTrivia(code: string, pos: number, sameLine: boolean): number {
    while (pos < code.length) {
        const ch = code[pos]
        if (isHorizontalSpace(ch)) {
            pos++
        } else if (isLineBreak(ch)) {
            if (sameLine) return pos
            pos++
        } else if (ch === "/" && code[pos + 1] === "/") {
            while (pos < code.length && !isLineBreak(code[pos])) pos++
        } else if (ch === "/" && code[pos + 1] === "*") {
            const end = code.indexOf("*/", pos + 2)
            const stop = end === -1 ? code.length : end + 2
            if (sameLine && /[\n\r\u2028\u2029]/.test(code.slice(pos, stop))) return pos
            pos = stop
        } else {
            return pos
        }
    }
    return pos
}

/** Returns the index just past the string literal starting at `pos`, or -1 if it is not terminated on its line. */
function skipStringLiteral(code: string, pos: number): number {
    const quote = code[pos]
    pos++
    while (pos < code.length) {
        const ch = code[pos]
        if (ch === "\\") {
            pos += 2
        } else if (ch === quote) {
            return pos + 1
        } else if (isLineBreak(ch)) {
            return -1
        } else {
            pos++
        }
    }
    return -1
}

/**
 * Find the end of the hashbang + directive prologue of `code`: the index right after the last
 * directive (including its `;`), or after the hashbang line's content, or 0 when there is neither.
 */
export function findDirectivePrologueEnd(code: string): number {
    let end = 0
    if (code.startsWith("#!")) {
        while (end < code.length && !isLineBreak(code[end])) end++
    }

    let pos = end
    for (;;) {
        pos = skipTrivia(code, pos, false)
        const ch = code[pos]
        if (ch !== '"' && ch !== "'") return end

        const afterString = skipStringLiteral(code, pos)
        if (afterString === -1) return end

        const next = skipTrivia(code, afterString, true)
        if (code[next] === ";") {
            end = next + 1
        } else if (next >= code.length || isLineBreak(code[next]) || code[next] === "}") {
            // ASI only ends the statement if the next line doesn't continue the expression
            // (e.g. `"a"\n.length`); `i` covers a following `in`/`instanceof`.
            const following = skipTrivia(code, next, false)
            if (following < code.length && EXPRESSION_CONTINUATION.has(code[following] ?? "")) {
                if (code[following] !== "i" || /^(in|instanceof)\b/.test(code.slice(following))) return end
            }
            end = afterString
        } else {
            return end
        }
        pos = end
    }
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
export function insertAfterDirectives(code: string, lines: string[]): InsertAfterDirectivesResult {
    if (lines.length === 0) return { code, insertedAtLine: 0, insertedLines: 0 }

    const prologueEnd = findDirectivePrologueEnd(code)
    if (prologueEnd === 0) {
        return { code: [...lines, code].join("\n"), insertedAtLine: 0, insertedLines: lines.length }
    }

    const lineEnd = skipTrivia(code, prologueEnd, true)
    const insertedAtLine = countLines(code, prologueEnd)
    if (lineEnd >= code.length) {
        return { code: [code, ...lines].join("\n"), insertedAtLine, insertedLines: lines.length }
    }
    if (isLineBreak(code[lineEnd])) {
        const breakLength = code[lineEnd] === "\r" && code[lineEnd + 1] === "\n" ? 2 : 1
        const at = lineEnd + breakLength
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

/** 1-based line number of the position `end` in `code`. */
function countLines(code: string, end: number): number {
    let line = 1
    for (let i = 0; i < end; i++) {
        const ch = code[i]
        if (ch === "\r" && code[i + 1] === "\n") continue
        if (isLineBreak(ch)) line++
    }
    return line
}
