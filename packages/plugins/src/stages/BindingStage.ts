import * as SWC from "@swc/core"
import type { DerivedExtractorBinding } from "@/types"
import { visit } from "@mochi-css/builder"
import { defineStage } from "@mochi-css/builder"
import type { FileCache, StageContext } from "@mochi-css/builder"
import { RefMap } from "@mochi-css/builder"
import type { BindingInfo, BindingDeclarator, LocalImport } from "@mochi-css/builder"
import { idToRef, type Ref } from "@mochi-css/builder"
import { isAssetImport, isLocalImport } from "@/utils"
import { StyleExprStage, type StyleExprStageOut } from "./StyleExprStage"

function collectBindingsFromPattern(
    pattern: SWC.Pattern,
    declarator: SWC.VariableDeclarator,
    declaration: SWC.VariableDeclaration,
    moduleItem: SWC.ModuleItem,
    bindings: RefMap<BindingInfo>,
): void {
    switch (pattern.type) {
        case "Identifier": {
            const ref = idToRef(pattern)
            bindings.set(ref, {
                identifier: pattern,
                ref,
                declarator: { type: "variable", declarator, declaration },
                moduleItem,
            })
            break
        }
        case "ObjectPattern":
            for (const prop of pattern.properties) {
                switch (prop.type) {
                    case "RestElement": {
                        collectBindingsFromPattern(prop.argument, declarator, declaration, moduleItem, bindings)
                        break
                    }
                    case "KeyValuePatternProperty": {
                        collectBindingsFromPattern(prop.value, declarator, declaration, moduleItem, bindings)
                        break
                    }
                }
                if (prop.type === "RestElement") {
                    collectBindingsFromPattern(prop.argument, declarator, declaration, moduleItem, bindings)
                } else if (prop.type === "AssignmentPatternProperty") {
                    const ref = idToRef(prop.key)
                    bindings.set(ref, {
                        identifier: prop.key,
                        ref,
                        declarator: {
                            type: "variable",
                            declarator,
                            declaration,
                        },
                        moduleItem,
                    })
                }
            }
            break
        case "ArrayPattern":
            for (const element of pattern.elements) {
                if (element) {
                    collectBindingsFromPattern(element, declarator, declaration, moduleItem, bindings)
                }
            }
            break
        case "RestElement":
            collectBindingsFromPattern(pattern.argument, declarator, declaration, moduleItem, bindings)
            break
        case "AssignmentPattern":
            collectBindingsFromPattern(pattern.left, declarator, declaration, moduleItem, bindings)
            break
    }
}

type BindingStageResult = {
    /** All module-level variable, function, class, and import bindings in this file. */
    moduleBindings: RefMap<BindingInfo>
    /** Import bindings that resolve to a local file (used for cross-file propagation). */
    localImports: RefMap<LocalImport>
    /** `import * as ns` bindings that resolve to a local file → that file's absolute path. */
    namespaceImports: RefMap<string>
    /** Identifier nodes referenced in expressions (used to determine what must be bundled). */
    references: Set<SWC.Identifier>
    /** Exported name → ref for every export in this file (excluding source-based reexports). */
    exports: Map<string, Ref>
    /** Exported name → DerivedExtractorBinding for derived extractors re-exported from this file. */
    exportedDerivedExtractors: Map<string, DerivedExtractorBinding>
}

/**
 * Output of {@link BindingStage}.
 *
 * - `fileBindings` — per-file cache of bindings, imports, references, and exports
 * - `derived` — forwarded from {@link StyleExprStage} for downstream stages
 * - `styleExprs` — forwarded from {@link StyleExprStage} for downstream stages
 */
export type BindingStageOut = {
    fileBindings: FileCache<BindingStageResult>
    derived: StyleExprStageOut["derived"]
    styleExprs: StyleExprStageOut["styleExprs"]
}

/**
 * Module binding collection.
 *
 * Makes two passes over each file's AST:
 * 1. Collects all module-level bindings (imports, variables, functions, classes, exports)
 *    and local imports (imports from `./` or `../` paths that resolve to a known file).
 * 2. Walks the full AST to collect identifier references used in expressions.
 *    References at scope depth > 0 (inside functions/classes) are excluded — only
 *    module-scope references matter for bundling decisions.
 *
 * Also populates `exportedDerivedExtractors` by intersecting the exports' map with
 * derived extractor bindings, enabling {@link CrossFileDerivedStage} to propagate
 * derived extractors across file boundaries.
 *
 * Depends on {@link StyleExprStage} and {@link ImportStage}.
 */
export const BindingStage = defineStage({
    dependsOn: [StyleExprStage] as const,
    init(context: StageContext, styleExprInst: StyleExprStageOut): BindingStageOut {
        const { registry, resolveImport, log: onDiagnostic, assetExtensions } = context
        const fileBindings = registry.fileCache(
            (file) => [registry.fileData.for(file), styleExprInst.derived.for(file)],
            (file): BindingStageResult => {
                const { ast } = registry.fileData.for(file).get()
                const { derivedBindings } = styleExprInst.derived.for(file).get()

                const moduleBindings = new RefMap<BindingInfo>()
                const localImports = new RefMap<LocalImport>()
                const namespaceImports = new RefMap<string>()
                const references = new Set<SWC.Identifier>()
                const exports = new Map<string, Ref>()
                const exportedLocals: { exportedName: string; localName: string }[] = []

                // Pass 3: Collect module-level bindings, local imports, and exports
                for (const item of ast.body) {
                    switch (item.type) {
                        case "ImportDeclaration": {
                            const isLocal = isLocalImport(item.source.value)
                            const sourcePath = isLocal ? resolveImport(file, item.source.value) : null

                            if (isLocal && sourcePath === null && !isAssetImport(item.source.value, assetExtensions)) {
                                onDiagnostic({
                                    code: "MOCHI_UNRESOLVED_IMPORT",
                                    message: `Cannot resolve local import "${item.source.value}"`,
                                    severity: "warning",
                                    file,
                                    line: item.source.span.start,
                                })
                            }

                            for (const specifier of item.specifiers) {
                                const ref = idToRef(specifier.local)

                                if (specifier.type === "ImportNamespaceSpecifier") {
                                    if (sourcePath) namespaceImports.set(ref, sourcePath)
                                    moduleBindings.set(ref, {
                                        identifier: specifier.local,
                                        ref,
                                        declarator: { type: "import", specifier, declaration: item },
                                        moduleItem: item,
                                    })
                                    continue
                                }

                                const sourceName =
                                    specifier.type === "ImportSpecifier"
                                        ? (specifier.imported?.value ?? ref.name)
                                        : "default"

                                if (sourcePath) {
                                    localImports.set(ref, {
                                        localRef: ref,
                                        sourcePath,
                                        exportName: sourceName,
                                    })
                                }

                                moduleBindings.set(ref, {
                                    identifier: specifier.local,
                                    ref,
                                    declarator: {
                                        type: "import",
                                        specifier,
                                        declaration: item,
                                    },
                                    moduleItem: item,
                                })
                            }
                            break
                        }

                        case "VariableDeclaration":
                            for (const declarator of item.declarations) {
                                collectBindingsFromPattern(declarator.id, declarator, item, item, moduleBindings)
                            }
                            break

                        case "FunctionDeclaration": {
                            const ref = idToRef(item.identifier)
                            moduleBindings.set(ref, {
                                identifier: item.identifier,
                                ref,
                                declarator: {
                                    type: "function",
                                    declaration: item,
                                },
                                moduleItem: item,
                            })
                            break
                        }

                        case "ClassDeclaration": {
                            const ref = idToRef(item.identifier)
                            moduleBindings.set(ref, {
                                identifier: item.identifier,
                                ref,
                                declarator: {
                                    type: "class",
                                    declaration: item,
                                },
                                moduleItem: item,
                            })
                            break
                        }

                        case "ExportDeclaration": {
                            const decl = item.declaration
                            if (decl.type === "VariableDeclaration") {
                                for (const declarator of decl.declarations) {
                                    collectBindingsFromPattern(declarator.id, declarator, decl, item, moduleBindings)
                                    if (declarator.id.type === "Identifier") {
                                        const ref = idToRef(declarator.id)
                                        exports.set(ref.name, ref)
                                    } else if (declarator.id.type === "ObjectPattern") {
                                        for (const prop of declarator.id.properties) {
                                            if (prop.type === "AssignmentPatternProperty") {
                                                const ref = idToRef(prop.key)
                                                exports.set(prop.key.value, ref)
                                            } else if (
                                                prop.type === "KeyValuePatternProperty" &&
                                                prop.value.type === "Identifier"
                                            ) {
                                                const exportedName =
                                                    prop.key.type === "Identifier" ? prop.key.value : null
                                                if (!exportedName) continue
                                                const ref = idToRef(prop.value)
                                                exports.set(exportedName, ref)
                                            }
                                        }
                                    }
                                }
                                break
                            }
                            const identifier =
                                decl.type === "FunctionDeclaration" || decl.type === "ClassDeclaration"
                                    ? decl.identifier
                                    : null
                            if (!identifier) break
                            const ref = idToRef(identifier)
                            const type = decl.type === "FunctionDeclaration" ? "function" : "class"
                            moduleBindings.set(ref, {
                                identifier,
                                ref,
                                declarator: {
                                    type,
                                    declaration: decl,
                                } as BindingDeclarator,
                                moduleItem: item,
                            })
                            exports.set(ref.name, ref)
                            break
                        }

                        case "ExportNamedDeclaration":
                            if (item.source) break // source-based reexports handled by ExportsStage
                            for (const specifier of item.specifiers) {
                                if (specifier.type !== "ExportSpecifier") continue
                                const localName =
                                    specifier.orig.type === "Identifier" ? specifier.orig.value : specifier.orig.value
                                exportedLocals.push({ exportedName: specifier.exported?.value ?? localName, localName })
                            }
                            break

                        case "ExportDefaultExpression":
                            // `export default Icon` — only a named binding can be traced to its declaration.
                            if (item.expression.type === "Identifier") {
                                exportedLocals.push({ exportedName: "default", localName: item.expression.value })
                            }
                            break
                    }
                }

                // `export { Icon }` may come before `const Icon`, so resolve once all bindings are known.
                for (const { exportedName, localName } of exportedLocals) {
                    const binding = moduleBindings.getByName(localName)
                    if (binding) exports.set(exportedName, binding.ref)
                }

                // Pass 4: Collect references (identifiers used in expressions)
                visit.module(
                    ast,
                    {
                        functionDeclaration(_, { descend, context }) {
                            descend({
                                ...context,
                                scopeDepth: context.scopeDepth + 1,
                            })
                        },
                        functionExpression(_, { descend, context }) {
                            descend({
                                ...context,
                                scopeDepth: context.scopeDepth + 1,
                            })
                        },
                        arrowFunctionExpression(_, { descend, context }) {
                            descend({
                                ...context,
                                scopeDepth: context.scopeDepth + 1,
                            })
                        },
                        classMethod(_, { descend, context }) {
                            descend({
                                ...context,
                                scopeDepth: context.scopeDepth + 1,
                            })
                        },
                        variableDeclarator(node) {
                            if (node.init) {
                                visit.expression(
                                    node.init,
                                    {
                                        identifier(id) {
                                            references.add(id)
                                        },
                                    },
                                    null,
                                )
                            }
                        },
                        param() {
                            /* skip parameters */
                        },
                        pattern() {
                            /* skip patterns */
                        },
                        identifier(node, { context }) {
                            if (context.scopeDepth === 0) {
                                references.add(node)
                            }
                        },
                        tsType() {
                            /* empty */
                        },
                    },
                    { scopeDepth: 0 },
                )

                // Post-pass: populate exportedDerivedExtractors
                const exportedDerivedExtractors = new Map<string, DerivedExtractorBinding>()
                for (const [exportName, ref] of exports) {
                    const binding = derivedBindings.get(ref)
                    if (binding) {
                        exportedDerivedExtractors.set(exportName, binding)
                    }
                }

                return {
                    moduleBindings,
                    localImports,
                    namespaceImports,
                    references,
                    exports,
                    exportedDerivedExtractors,
                }
            },
        )

        return {
            fileBindings,
            derived: styleExprInst.derived,
            styleExprs: styleExprInst.styleExprs,
        }
    },
})
