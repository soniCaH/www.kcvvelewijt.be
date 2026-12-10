/** One rule, proven on bad and good samples at one file; the shape every workspace's `proveRuleCases` takes. */
export type NoLegacyNameCase = {
  rule: string;
  file: string;
  violations: string[];
  allowed: string[];
  cwd?: string;
};

export const noLegacyNameCases: (options: {
  file: string;
  cwd?: string;
  jsx?: boolean;
}) => NoLegacyNameCase[];
