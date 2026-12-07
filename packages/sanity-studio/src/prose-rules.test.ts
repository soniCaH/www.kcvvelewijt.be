/**
 * Prose rules of this package's CLAUDE.md that a script can hold (#3972): R175
 * (a launcher card's `ui.description` is at most 100 characters and its
 * `ui.icon` is a kebab-case name string) and R176 (a structure fragment file
 * exports a single named function); and, over the real schema types (#4000),
 * R59 (every editor-authored document type has a guide entry) and R60 (a
 * document type declares groups with exactly one `default: true`). Each rule is
 * a pure check proven on a bad and a good sample, then run over the real
 * manifests, files and types.
 */
import {readdirSync, readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {schemaTypes} from '@kcvv/sanity-schemas'
import ts from 'typescript'
import {describe, expect, it} from 'vitest'
import {guideContent} from './inspectors/guide-content'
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

/**
 * A structure fragment holds one exported value, and it is a named function (arrow or
 * declaration). Read with the TypeScript compiler: a wrapped signature, a second binding
 * in one `export const a = ..., b = ...` and an `export {x}` are all seen.
 */
const structureFileBreaks = (path: string, code: string): string[] => {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const exported = (node: ts.Node): boolean =>
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  const isDefault = (node: ts.Node): boolean =>
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
  const values = source.statements.flatMap((node) => {
    if (ts.isVariableStatement(node) && exported(node)) {
      return node.declarationList.declarations.map(
        (d) =>
          !!d.initializer &&
          (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)),
      )
    }
    if (ts.isFunctionDeclaration(node) && exported(node)) return [!isDefault(node)]
    if (ts.isExportAssignment(node)) return [false]
    if (ts.isExportDeclaration(node) && !node.isTypeOnly) return [false]
    return []
  })
  const types = source.statements.some(
    (node) =>
      (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) && exported(node),
  )
  return [
    ...(values.length === 1 ? [] : [`${path}: ${values.length} value exports, want exactly one`]),
    ...(values.length === 1 && !values[0]
      ? [`${path}: the one export is not a named function`]
      : []),
    ...(types ? [`${path}: exports a type beside the function`] : []),
  ]
}

// ---------------------------------------------------------------------------
// R59 and R60
// ---------------------------------------------------------------------------

interface TypeLike {
  name?: string
  type?: string
  groups?: Array<{name?: string; default?: boolean}>
}

/**
 * The document types no editor authors: a site form or the sync creates them, so a guide panel at the top of
 * the form would teach nobody. A new one is a deliberate edit, with its reason. Every other document type is
 * editor-authored and needs a guide entry (`guideContent`).
 */
const NOT_EDITOR_AUTHORED: Record<string, string> = {
  membershipApplication:
    'created by the public `/club/word-lid` form through the BFF; editors only follow it up',
}

const documentNames = (types: readonly TypeLike[]): string[] =>
  types.flatMap((t) => (t.type === 'document' && t.name ? [t.name] : []))

const guideBreaks = (
  types: readonly TypeLike[],
  guide: Record<string, unknown>,
  exempt: Record<string, string>,
): string[] => {
  const documents = documentNames(types)
  return [
    ...documents
      .filter((name) => !(name in guide) && !(name in exempt))
      .map((name) => `${name}: an editor-authored document type with no guide entry`),
    ...Object.keys(exempt)
      .filter((name) => !documents.includes(name))
      .map((name) => `${name}: exempt, but no document type of that name exists`),
    ...Object.keys(exempt)
      .filter((name) => name in guide)
      .map((name) => `${name}: exempt, but it has a guide entry: drop it from the exempt list`),
  ]
}

/** A document type declares `groups`, and exactly one of them is `default: true`. */
const groupBreaks = (types: readonly TypeLike[]): string[] =>
  types
    .filter((t) => t.type === 'document')
    .flatMap((t) => {
      const groups = t.groups ?? []
      const defaults = groups.filter((g) => g.default === true).length
      if (groups.length === 0) return [`${t.name}: declares no groups`]
      return defaults === 1 ? [] : [`${t.name}: ${defaults} default groups, want exactly one`]
    })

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
    // A second binding in one statement is a second export.
    expect(
      structureFileBreaks('a.ts', 'export const staffStructure = (S: S) => S.list(), extra = 1\n'),
    ).toEqual(['a.ts: 2 value exports, want exactly one'])
    // A wrapped signature is still one named function.
    expect(
      structureFileBreaks(
        'a.ts',
        'export const staffStructure = (\n  S: StructureBuilder,\n  other?: string,\n): X =>\n  S.list()\n',
      ),
    ).toEqual([])
    expect(
      structureFileBreaks('a.ts', 'export default function staffStructure(S: S) {}\n'),
    ).toHaveLength(1)
  })
})

describe('the real manifests and files', () => {
  it('every launcher card has a description of at most 100 characters and a kebab-case icon (R175)', () => {
    expect(launcherTemplates.length).toBeGreaterThan(5)
    expect(launcherCardBreaks(launcherTemplates)).toEqual([])
  })

  it('every editor-authored document type has a guide entry (R59)', () => {
    expect(documentNames(schemaTypes).length).toBeGreaterThan(10)
    expect(guideBreaks(schemaTypes, guideContent, NOT_EDITOR_AUTHORED)).toEqual([])
  })

  it('every document type declares groups with exactly one default (R60)', () => {
    expect(groupBreaks(schemaTypes)).toEqual([])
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

describe('guide entries and field groups, on known samples', () => {
  const doc = (name: string, groups?: TypeLike['groups']): TypeLike => ({name, type: 'document', groups})

  it('R59 reports a document type with no guide entry and a stale or needless exemption', () => {
    expect(guideBreaks([doc('a')], {a: {}}, {})).toEqual([])
    expect(guideBreaks([doc('a')], {}, {a: 'a form creates it'})).toEqual([])
    expect(guideBreaks([doc('a')], {}, {})).toEqual([
      'a: an editor-authored document type with no guide entry',
    ])
    // An object type is not a document: it never needs a guide.
    expect(guideBreaks([{name: 'o', type: 'object'}], {}, {})).toEqual([])
    expect(guideBreaks([doc('a')], {a: {}}, {gone: 'removed'})).toEqual([
      'gone: exempt, but no document type of that name exists',
    ])
    expect(guideBreaks([doc('a')], {a: {}}, {a: 'a form creates it'})).toEqual([
      'a: exempt, but it has a guide entry: drop it from the exempt list',
    ])
  })

  it('R60 reports a document type with no groups, no default group or two', () => {
    expect(groupBreaks([doc('a', [{name: 'x', default: true}, {name: 'y'}])])).toEqual([])
    expect(groupBreaks([doc('a')])).toEqual(['a: declares no groups'])
    expect(groupBreaks([doc('a', [])])).toEqual(['a: declares no groups'])
    expect(groupBreaks([doc('a', [{name: 'x'}, {name: 'y'}])])).toEqual([
      'a: 0 default groups, want exactly one',
    ])
    expect(
      groupBreaks([doc('a', [{name: 'x', default: true}, {name: 'y', default: true}])]),
    ).toEqual(['a: 2 default groups, want exactly one'])
    // An object type has no tabs of its own: it is not read.
    expect(groupBreaks([{name: 'o', type: 'object'}])).toEqual([])
  })
})
