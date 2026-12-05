/**
 * Prose rules of this package's CLAUDE.md that a script can hold (#3972): R175
 * (a launcher card's `ui.description` is at most 100 characters and its
 * `ui.icon` is a kebab-case name string) and R176 (a structure fragment file
 * exports a single named function). Each rule is a pure check proven on a bad
 * and a good sample, then run over the real manifests and files.
 */
import {readdirSync, readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe, expect, it} from 'vitest'
import {launcherTemplates} from './templates'

// ---------------------------------------------------------------------------
// R175
// ---------------------------------------------------------------------------

const MAX_DESCRIPTION = 100
const KEBAB_CASE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u

interface CardLike {
  id: string
  ui?: {description?: unknown; icon?: unknown}
}

const launcherCardBreaks = (cards: CardLike[]): string[] => {
  return cards.flatMap((card) => {
    const {description, icon} = card.ui ?? {}
    return [
      ...(typeof description === 'string' && description.length <= MAX_DESCRIPTION
        ? []
        : [`${card.id}: ui.description is missing or over ${MAX_DESCRIPTION} characters`]),
      ...(typeof icon === 'string' && KEBAB_CASE.test(icon)
        ? []
        : [`${card.id}: ui.icon is not a kebab-case name string`]),
    ]
  })
}

// ---------------------------------------------------------------------------
// R176
// ---------------------------------------------------------------------------

const COMMENT_OR_STRING =
  /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g

/** Source without comments; strings stay. */
const stripComments = (code: string): string =>
  code.replace(COMMENT_OR_STRING, (token) => (token.startsWith('/') ? '' : token))

/** A structure fragment holds one `export`, and it is a named function (arrow or declaration). */
const structureFileBreaks = (path: string, code: string): string[] => {
  const clean = stripComments(code)
  // `export type {X}` and `export interface` are types, not exports of a value.
  const exports = Array.from(
    clean.matchAll(/^export\s+(?!type\b|interface\b)([^\n]*)/gmu),
    (m) => m[1]!,
  )
  const types = /^export\s+(?:type|interface)\b/mu.test(clean)
  const breaks: string[] = []
  if (exports.length !== 1) {
    breaks.push(`${path}: ${exports.length} value exports, want exactly one`)
  }
  const [only] = exports
  const named =
    only !== undefined &&
    (/^const\s+[a-zA-Z_$][\w$]*\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*(?::[^=]+)?=>/u.test(
      only,
    ) ||
      /^(?:async\s+)?function\s+[a-zA-Z_$][\w$]*\s*\(/u.test(only))
  if (exports.length === 1 && !named) {
    breaks.push(`${path}: the one export is not a named function`)
  }
  if (types) breaks.push(`${path}: exports a type beside the function`)
  return breaks
}

// ===========================================================================

describe('launcher cards, on known samples', () => {
  it('R175 reports a description over 100 characters and an icon that is not a kebab-case string', () => {
    const ok = {id: 'a', ui: {description: 'x'.repeat(100), icon: 'help-circle'}}
    expect(launcherCardBreaks([ok])).toEqual([])
    expect(launcherCardBreaks([{...ok, ui: {...ok.ui, description: 'x'.repeat(101)}}])).toEqual([
      'a: ui.description is missing or over 100 characters',
    ])
    for (const icon of ['HelpCircle', 'help_circle', 'Help-circle', '-help', 'help-', '', 3, undefined]) {
      expect(launcherCardBreaks([{...ok, ui: {...ok.ui, icon}}]), String(icon)).toHaveLength(1)
    }
    expect(launcherCardBreaks([{id: 'b'}])).toHaveLength(2)
    expect(launcherCardBreaks([{...ok, ui: {...ok.ui, description: undefined}}])).toHaveLength(1)
  })
})

describe('structure fragments, on known samples', () => {
  const fn = "export const staffStructure = (S: StructureBuilder) => {\n  return S.list()\n}\n"

  it('R176 reports a second export, a default export, a constant and a type beside the function', () => {
    expect(structureFileBreaks('a.ts', fn)).toEqual([])
    expect(structureFileBreaks('a.ts', 'export function staffStructure(S: S) {\n}\n')).toEqual([])
    expect(structureFileBreaks('a.ts', 'export const a = async (S: S): Promise<X> => 1\n')).toEqual([])
    expect(structureFileBreaks('a.ts', `${fn}export const helper = (x: number) => x\n`)).toEqual([
      'a.ts: 2 value exports, want exactly one',
    ])
    expect(structureFileBreaks('a.ts', 'const a = (S: S) => 1\nexport default a\n')).toHaveLength(1)
    expect(structureFileBreaks('a.ts', 'export const LABEL = "x"\n')).toEqual([
      'a.ts: the one export is not a named function',
    ])
    expect(structureFileBreaks('a.ts', 'const f = (S: S) => 1\nexport {f}\n')).toHaveLength(1)
    expect(structureFileBreaks('a.ts', 'const a = 1\n')).toEqual([
      'a.ts: 0 value exports, want exactly one',
    ])
    expect(structureFileBreaks('a.ts', `export type Shape = string\n${fn}`)).toEqual([
      'a.ts: exports a type beside the function',
    ])
    expect(structureFileBreaks('a.ts', `// export const x = 1\n${fn}`)).toEqual([])
  })
})

describe('the real manifests and files', () => {
  it('every launcher card has a description of at most 100 characters and a kebab-case icon (R175)', () => {
    expect(launcherTemplates.length).toBeGreaterThan(5)
    expect(launcherCardBreaks(launcherTemplates)).toEqual([])
  })

  it('every structure fragment file exports a single named function (R176)', () => {
    const dir = resolve(__dirname, 'structure')
    const files = readdirSync(dir).filter((f) => /\.ts$/u.test(f) && !/\.test\.ts$/u.test(f))
    expect(files.length).toBeGreaterThan(2)
    expect(
      files.flatMap((f) => structureFileBreaks(f, readFileSync(resolve(dir, f), 'utf8'))),
    ).toEqual([])
  })
})
