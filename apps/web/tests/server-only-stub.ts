// Stands in for the `server-only` package under Vitest and Storybook, where the package would throw.
// `next build` resolves the real one: a `"use client"` file that reaches `lib/env/server.ts` fails the build.
export {};
