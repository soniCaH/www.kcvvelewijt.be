/** `1 blad` / `4 bladen`: a count with its Dutch singular or plural noun, for Studio previews. */
export const countLabel = (count: number, singular: string, plural: string): string =>
  `${count} ${count === 1 ? singular : plural}`
