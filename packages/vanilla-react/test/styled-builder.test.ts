import { describe, expect, it } from "vitest"
import { Builder, parseSource, RolldownBundler, VmRunner } from "@mochi-css/builder"
import { PluginContextCollector } from "@mochi-css/plugins"
import dedent from "dedent"
import path from "path"
import { defineConfig } from "@/config"
import { noop, type OnDiagnostic } from "@mochi-css/core"

async function runDefineConfig(sourceCode: string, filePath: string) {
    return runDefineConfigFiles({ [filePath]: sourceCode })
}

async function runDefineConfigFiles(files: Record<string, string>, onDiagnostic: OnDiagnostic = noop) {
    const config = defineConfig({})

    const modules = await Promise.all(
        Object.entries(files).map(([filePath, sourceCode]) => parseSource(sourceCode, filePath)),
    )

    // Build the plugin context from defineConfig's plugins
    const ctx = new PluginContextCollector()
    for (const plugin of config.plugins ?? []) {
        plugin.onLoad?.(ctx)
    }

    return await new Builder({
        onDiagnostic,
        roots: ["./"],
        bundler: new RolldownBundler(),
        runner: new VmRunner(),
        stages: [...ctx.getStages()],
        sourceTransforms: [...ctx.getSourceTransforms()],
        postEvalTransforms: [...ctx.getPostEvalTransforms()],
        emitHooks: [...ctx.getEmitHooks()],
        cleanup: () => {
            ctx.runCleanup()
        },
        initializeStages: ctx.getInitializeStages(),
        prepareAnalysis: ctx.getPrepareAnalysis(),
        getFileData: ctx.getGetFileData(),
        invalidateFiles: ctx.getInvalidateFiles(),
        resetCrossFileState: ctx.getResetCrossFileState(),
        getFilesToBundle: ctx.getGetFilesToBundle(),
    }).collectStylesFromModules(modules)
}

describe("styled builder pipeline", () => {
    it("generates sourcemod with _mochiPrebuilt including variant class names", async () => {
        const filePath = path.resolve("src/page.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"

            export const Title = styled("div", {
                height: 20,
                variants: {
                    color: {
                        red: { color: "red" },
                        green: { color: "green" }
                    }
                },
                defaultVariants: { color: "red" }
            })
        `

        const { chunks, modifiedSources } = await runDefineConfig(source, filePath)

        // Should have a sourcemod for this file
        expect(modifiedSources.has(filePath)).toBe(true)
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const sourcemod = modifiedSources.get(filePath)!

        // Sourcemod should contain _mochiPrebuilt
        expect(sourcemod).toContain("_mochiPrebuilt")

        // Sourcemod should NOT still contain the inline style object (it's been replaced)
        expect(sourcemod).not.toContain('"height"')

        // Sourcemod should have the variant class names in _mochiPrebuilt (non-empty)
        // Check CSS output has variant selectors
        const cssChunks = [...chunks.entries()].flatMap(([, v]) => [...v])
        const css = cssChunks.join("\n")

        // CSS should have variant rules
        expect(css).toMatch(/\.s-[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/)
    })

    it("inserts the _mochiPrebuilt import after directives", async () => {
        const filePath = path.resolve("src/page.tsx")
        const source = dedent`
            "use client"

            import { styled } from "@mochi-css/vanilla-react"

            export const Title = styled("div", { height: 20 })
        `

        const { modifiedSources } = await runDefineConfig(source, filePath)

        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const sourcemod = modifiedSources.get(filePath)!
        expect(sourcemod.trimStart()).toMatch(/^"use client";?\s*import \{\s*_mochiPrebuilt\s*\}/)
    })

    it("_mochiPrebuilt call has non-empty variantClassNames", async () => {
        const filePath = path.resolve("src/page.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"

            export const Title = styled("div", {
                variants: {
                    color: {
                        red: { color: "red" },
                        green: { color: "green" }
                    }
                }
            })
        `

        const { modifiedSources } = await runDefineConfig(source, filePath)

        expect(modifiedSources.has(filePath)).toBe(true)
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const sourcemod = modifiedSources.get(filePath)!

        // The _mochiPrebuilt call should have a non-empty second arg (variantClassNames)
        // Parse out the call: _mochiPrebuilt([...], {...}, {...})
        // The second arg should NOT be {} (empty)
        expect(sourcemod).toContain('"red"')
        expect(sourcemod).toContain('"green"')
    })

    it("preserves :: double colon for pseudo-element selectors in generated CSS", async () => {
        const filePath = path.resolve("src/page.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"

            export const Box = styled("div", {
                "&::after": { content: '""' },
                "&::before": { content: '""' },
                "& > li:not(:last-child)::after": { content: '""' },
            })
        `

        const { chunks } = await runDefineConfig(source, filePath)

        const cssChunks = [...chunks.entries()].flatMap(([, v]) => [...v])
        const css = cssChunks.join("\n")

        expect(css).toContain("::after")
        expect(css).toContain("::before")
        expect(css).not.toMatch(/(?<!:):after/)
        expect(css).not.toMatch(/(?<!:):before/)
    })

    it("merges css() result with additional styled variants in _mochiPrebuilt", async () => {
        const filePath = path.resolve("src/Text.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"
            import { css } from "@mochi-css/vanilla"

            const textStyles = css({
                color: "white",
                variants: {
                    color: {
                        dim: { color: "gray" },
                        bright: { color: "yellow" }
                    }
                }
            })

            export const EN = styled("p", textStyles)

            export const JP = styled("p", textStyles, {
                fontWeight: 300,
                variants: {
                    vertical: {
                        true: {
                            writingMode: "vertical-rl"
                        }
                    }
                }
            })
        `

        const { modifiedSources } = await runDefineConfig(source, filePath)

        expect(modifiedSources.has(filePath)).toBe(true)
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const sourcemod = modifiedSources.get(filePath)!

        // EN should be substituted with _mochiPrebuilt containing color variants
        expect(sourcemod).toContain('"dim"')
        expect(sourcemod).toContain('"bright"')

        // JP should be substituted with _mochiPrebuilt containing BOTH color AND vertical variants
        expect(sourcemod).toContain('"vertical"')
        expect(sourcemod).toContain('"true"')

        // JP's _mochiPrebuilt should have BOTH color and vertical variants
        // (textStyles color variants merged with styled's vertical variant)
        const jpMatch = /JP = styled\("p", _mochiPrebuilt\(([\s\S]*?)\)\)/.exec(sourcemod)
        expect(jpMatch).toBeTruthy()
        expect(jpMatch?.[0]).toContain('"color"')
        expect(jpMatch?.[0]).toContain('"vertical"')
    })

    it("preserves explicit className through the remap pipeline", async () => {
        const filePath = path.resolve("src/button.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"

            export const Button = styled("button", {
                className: "my-button",
                color: "red",
                variants: {
                    size: {
                        sm: { fontSize: "12px" },
                        lg: { fontSize: "18px" }
                    }
                }
            })
        `

        const { chunks, modifiedSources } = await runDefineConfig(source, filePath)

        const cssChunks = [...chunks.entries()].flatMap(([, v]) => [...v])
        const css = cssChunks.join("\n")

        expect(css).toContain(".my-button")
        expect(css).toContain("color: red")

        const sourcemod = modifiedSources.get(filePath)
        expect(sourcemod).toContain('"my-button"')
    })

    it("explicit className is not remapped but variant classes still are", async () => {
        const filePath = path.resolve("src/card.tsx")
        const source = dedent`
            import { styled } from "@mochi-css/vanilla-react"

            export const Card = styled("div", {
                className: "card",
                padding: "16px",
                variants: {
                    elevated: {
                        true: { boxShadow: "0 2px 4px rgba(0,0,0,.1)" }
                    }
                }
            })
        `

        const { chunks, modifiedSources } = await runDefineConfig(source, filePath)

        const cssChunks = [...chunks.entries()].flatMap(([, v]) => [...v])
        const css = cssChunks.join("\n")

        expect(css).toContain(".card")
        const sourcemod = modifiedSources.get(filePath)
        expect(sourcemod).toContain('"card"')

        // Variant class names should still be auto-generated (not "card")
        const variantMatch = /"elevated":\s*\{\s*"true":\s*"([^"]+)"/.exec(sourcemod ?? "")
        expect(variantMatch).toBeTruthy()
        expect(variantMatch?.[1]).not.toBe("card")
    })
})

describe("values used inside other styles", () => {
    const cssOf = async (source: string) => {
        const { chunks } = await runDefineConfig(source, path.resolve("src/values.tsx"))
        return [...chunks.entries()].flatMap(([, v]) => [...v]).join("\n")
    }

    it("puts a keyframes name into a template string", async () => {
        const css = await cssOf(dedent`
            import { css, keyframes } from "@mochi-css/vanilla"

            const pulse = keyframes({ "50%": { opacity: 0.5 } })
            export const a = css({ animation: \`\${pulse} 1s ease-in-out infinite\` })
            export const b = css({ animationName: pulse.toString() })
        `)
        const name = /@keyframes (\S+)/.exec(css)?.[1]
        expect(name).toBeTruthy()
        expect(css).toContain(`animation: ${name} 1s ease-in-out infinite;`)
        expect(css).toContain(`animation-name: ${name};`)
        expect(css).not.toContain("[object Object]")
    })

    it("puts a style's class into a selector", async () => {
        const css = await cssOf(dedent`
            import { css } from "@mochi-css/vanilla"

            const box = css({ color: "red" })
            export const label = css({ [\`\${box} &\`]: { color: "blue" } })
        `)
        expect(css).toMatch(/\.[\w-]+ \.[\w-]+ \{\s*color: blue;/)
        expect(css).not.toContain("[object Object]")
    })
})

describe("targeting a component from another file", () => {
    const styledImport = `import { styled } from "@mochi-css/vanilla-react"`

    // `icon` must define a red `Icon`; `btn` must target it as `iconRef` on hover.
    const expectHoverTarget = async (dir: string, icon: string, btnImport: string, iconRef: string) => {
        const diagnostics: string[] = []
        const { chunks } = await runDefineConfigFiles(
            {
                [path.resolve(`src/${dir}/icon.tsx`)]: `${styledImport}\n${icon}`,
                [path.resolve(`src/${dir}/btn.tsx`)]: dedent`
                    ${styledImport}
                    ${btnImport}
                    export const Btn = styled("button", { [\`&:hover \${${iconRef}}\`]: { color: "blue" } })
                `,
            },
            (d) => diagnostics.push(`${d.code}: ${d.message}`),
        )
        const css = [...chunks.values()].flatMap((v) => [...v]).join("\n")
        const iconClass = /\.([\w-]+) \{\s*color: red;/.exec(css)?.[1]

        expect(diagnostics).toEqual([])
        expect(iconClass).toBeTruthy()
        expect(css).toMatch(new RegExp(`:hover \\.${iconClass} \\{\\s*color: blue;`))
        expect(css).not.toContain("undefined")
    }

    it("resolves a component exported through an export list", async () => {
        await expectHoverTarget(
            "list",
            `const Icon = styled("span", { color: "red" })\nexport { Icon }`,
            `import { Icon } from "./icon"`,
            "Icon",
        )
    })

    it("resolves an aliased export list placed before the declaration", async () => {
        await expectHoverTarget(
            "alias",
            `export { Icon as Glyph }\nconst Icon = styled("span", { color: "red" })`,
            `import { Glyph } from "./icon"`,
            "Glyph",
        )
    })

    it("resolves a default-exported component imported under another name", async () => {
        await expectHoverTarget(
            "default",
            `const Icon = styled("span", { color: "red" })\nexport default Icon`,
            `import Glyph from "./icon"`,
            "Glyph",
        )
    })

    it("resolves a component accessed through a namespace import", async () => {
        await expectHoverTarget(
            "namespace",
            `export const Icon = styled("span", { color: "red" })`,
            `import * as ui from "./icon"`,
            "ui.Icon",
        )
    })

    it("resolves a computed member of a namespace import held in a local", async () => {
        await expectHoverTarget(
            "namespace-local",
            `export const Icon = styled("span", { color: "red" })`,
            `import * as ui from "./icon"\nconst Target = ui["Icon"]`,
            "Target",
        )
    })

    it("resolves a component exported as default through an export list", async () => {
        await expectHoverTarget(
            "list-default",
            `const Icon = styled("span", { color: "red" })\nexport { Icon as default }`,
            `import Icon from "./icon"`,
            "Icon",
        )
    })
})
