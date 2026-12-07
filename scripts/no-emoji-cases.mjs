// The fixture cases of R73, no emoji as an icon (#4000), written once: every workspace with an
// `eslint.config.mjs` proves `kcvv/no-emoji` against its own config, so a workspace that stops loading the rule
// fails there. The cases are data for each workspace's `proveRuleCases` harness; a selector that fails to parse
// fails silently, so each bad sample must be reported and each good form must not be. Test files are free.

const VIOLATIONS = [
  'const a = "📅 Agenda";',
  "const a = '🆕 Nieuw';",
  // A text-presentation sign asked for as a picture with U+FE0F.
  'const a = "⚠️ Let op";',
  'const a = "\\u26A0\\uFE0F Let op";',
  // A sign that is a picture by default.
  'const a = "✅ klaar";',
  'const a = "❌ Afgewezen";',
  'const a = "⛔ Stop";',
  // A joined sequence.
  'const a = "👨‍👩‍👧";',
  "const a = `📞 ${name}`;",
  // An escape in a template makes the emoji too: its source text holds no picture, its value does.
  "const a = `\\u{1F4C5} Agenda`;",
  "const a = `\\u26A0\\uFE0F ${name}`;",
  'const a = "\\u{1F4C5} Agenda";',
  "const a = `${name} 📞`;",
  "const a = { title: '📋 Alle leden' };",
  "const a = { '📋': 1 };",
  "const a = tag`🔗 link`;",
  "const a = [1].map(() => '🔄');",
];

const ALLOWED = [
  // The typographic marks of the design system are text by default.
  'const a = "★ Lees verder";',
  'const a = "Volledige kalender ↗";',
  'const a = "→ meer";',
  'const a = "✓ Correct";',
  'const a = "⚠ WAARSCHUWING";',
  'const a = "✦ SLIM";',
  'const a = "© Club";',
  'const a = "·";',
  // Digits, `#` and `*` are `Emoji` but not pictures without U+FE0F.
  'const a = "Stap 1 # 2 * 3";',
  'const a = "Café, naïve, ü, €, —, …";',
  "const a = `${name} is klaar`;",
  "const a = `regel een\\nregel twee \\u00E9`;",
  "const a = 'gewone tekst';",
  // A comment is not a string.
  "// 📅 een commentaar\nconst a = 1;",
  "/* ⚠️ een blokcommentaar */\nconst a = 1;",
];

const JSX_VIOLATIONS = [
  "const A = () => <p>📅 Agenda</p>;",
  "const A = () => <p>Wedstrijd ⚠️</p>;",
  'const A = () => <p title="📅">x</p>;',
  "const A = () => <p>{'📅'}</p>;",
];

const JSX_ALLOWED = [
  "const A = () => <p>★ Lees verder</p>;",
  "const A = () => <p>Volledige kalender ↗</p>;",
  "const A = () => <p>Gewone tekst</p>;",
];

/**
 * @param {{ file: string, outOfScope: string[], jsx?: boolean, cwd?: string }} options
 *   `file`: a `.ts` path the samples are linted at; `outOfScope`: test files the same bad sample must pass at;
 *   `jsx`: also prove JSX text, at the `.tsx` twin of `file`; `cwd`: the workspace, for a harness that takes one.
 */
export const noEmojiCases = ({ file, outOfScope, jsx = false, cwd }) => {
  const base = { rule: "kcvv/no-emoji", ...(cwd ? { cwd } : {}) };
  return [
    { ...base, file, violations: VIOLATIONS, allowed: ALLOWED, outOfScope },
    ...(jsx
      ? [
          {
            ...base,
            file: file.replace(/\.ts$/u, ".tsx"),
            violations: JSX_VIOLATIONS,
            allowed: JSX_ALLOWED,
          },
        ]
      : []),
  ];
};
