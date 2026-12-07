/**
 * Narrows a lookup a story's `play` or render relies on (an element a query may miss, a fixture
 * `find`). A non-null assertion (`!`) would crash with no message and is a lint error in a story
 * (R02); this one names what was missing.
 */
export const present = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) {
    throw new Error(`Story setup: ${what} is missing`);
  }
  return value;
};
