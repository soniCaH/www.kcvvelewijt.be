/** One rule, proven on bad and good samples at one file; the shape every workspace's `proveRuleCases` takes. */
export type NoEmojiCase = {
  rule: string;
  file: string;
  violations: string[];
  allowed: string[];
  outOfScope?: string[];
  cwd?: string;
};

export const noEmojiCases: (options: {
  file: string;
  outOfScope: string[];
  jsx?: boolean;
  cwd?: string;
}) => NoEmojiCase[];
