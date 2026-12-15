import * as SWC from "@swc/core"
import { visit, idToRef } from "@mochi-css/builder"
import type { Ref, BindingInfo } from "@mochi-css/builder"
import type { FileInfo } from "./types"

export type ReexportResolver = (fileView: FileInfo, exportName: string) => { fileView: FileInfo; ref: Ref } | null

function bindingKey(filePath: string, ref: Ref): string {
    return `${filePath}:${ref.name}:${ref.id}`
}

export function propagateUsagesFromRef(
    analyzedBindings: Set<string>,
    filesInfo: Map<string, FileInfo>,
    fileInfo: FileInfo,
    ref: Ref,
    resolveReexport?: ReexportResolver,
): void {
    if (ref.id === undefined) return

    const key = bindingKey(fileInfo.filePath, ref)
    if (analyzedBindings.has(key)) return
    analyzedBindings.add(key)

    const localImport = fileInfo.localImports.get(ref)
    if (localImport) {
        propagateUsagesFromExport(
            analyzedBindings,
            filesInfo,
            localImport.sourcePath,
            localImport.exportName,
            resolveReexport,
        )
        const importBinding = fileInfo.moduleBindings.get(ref)
        if (importBinding) fileInfo.usedBindings.add(importBinding)
        return
    }

    const binding = fileInfo.moduleBindings.get(ref)
    if (!binding) return

    propagateUsagesFromBinding(analyzedBindings, filesInfo, fileInfo, binding, resolveReexport)
}

function propagateUsagesFromExport(
    analyzedBindings: Set<string>,
    filesInfo: Map<string, FileInfo>,
    sourcePath: string,
    exportName: string,
    resolveReexport?: ReexportResolver,
): void {
    const importedFileInfo = filesInfo.get(sourcePath)
    if (!importedFileInfo) return
    const exportedRef = importedFileInfo.exports.get(exportName)
    if (exportedRef) {
        propagateUsagesFromRef(analyzedBindings, filesInfo, importedFileInfo, exportedRef, resolveReexport)
        return
    }
    const resolved = resolveReexport?.(importedFileInfo, exportName)
    if (resolved) {
        propagateUsagesFromRef(analyzedBindings, filesInfo, resolved.fileView, resolved.ref, resolveReexport)
    }
}

/** Static member name of `ns.name` or `ns["name"]`, or null for any other member access. */
function staticMemberName(node: SWC.MemberExpression): string | null {
    if (node.property.type === "Identifier") return node.property.value
    if (node.property.type === "Computed" && node.property.expression.type === "StringLiteral") {
        return node.property.expression.value
    }
    return null
}

/**
 * Visitors that mark every binding an expression depends on as used. `ns.Icon` on an
 * `import * as ns` binding follows into the imported file's `Icon` export and keeps the import.
 */
function usageVisitors(
    analyzedBindings: Set<string>,
    filesInfo: Map<string, FileInfo>,
    fileInfo: FileInfo,
    resolveReexport?: ReexportResolver,
) {
    return {
        identifier(node: SWC.Identifier) {
            propagateUsagesFromRef(analyzedBindings, filesInfo, fileInfo, idToRef(node), resolveReexport)
        },
        memberExpression(
            node: SWC.MemberExpression,
            { descend, context }: { descend(this: void, c: null): void; context: null },
        ) {
            const memberName = node.object.type === "Identifier" ? staticMemberName(node) : null
            if (memberName === null || node.object.type !== "Identifier") {
                descend(context)
                return
            }
            const ref = idToRef(node.object)
            const sourcePath = fileInfo.namespaceImports.get(ref)
            if (sourcePath === undefined) {
                descend(context)
                return
            }
            const importBinding = fileInfo.moduleBindings.get(ref)
            if (importBinding) fileInfo.usedBindings.add(importBinding)
            propagateUsagesFromExport(analyzedBindings, filesInfo, sourcePath, memberName, resolveReexport)
        },
    }
}

function propagateUsagesFromBinding(
    analyzedBindings: Set<string>,
    filesInfo: Map<string, FileInfo>,
    fileInfo: FileInfo,
    binding: BindingInfo,
    resolveReexport?: ReexportResolver,
): void {
    if (fileInfo.usedBindings.has(binding)) return
    fileInfo.usedBindings.add(binding)

    if (binding.declarator.type === "variable" && binding.declarator.declarator.init) {
        visit.expression(
            binding.declarator.declarator.init,
            usageVisitors(analyzedBindings, filesInfo, fileInfo, resolveReexport),
            null,
        )
    }
}

export function propagateUsagesFromExpr(
    analyzedBindings: Set<string>,
    filesInfo: Map<string, FileInfo>,
    fileInfo: FileInfo,
    expr: SWC.Expression,
    resolveReexport?: ReexportResolver,
): void {
    visit.expression(expr, usageVisitors(analyzedBindings, filesInfo, fileInfo, resolveReexport), null)
}
