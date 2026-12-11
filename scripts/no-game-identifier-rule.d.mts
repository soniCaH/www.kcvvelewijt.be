/** One rule, proven on bad and good samples at one file; the shape every workspace's `proveRuleCases` takes. */
export type NoDomainWordCase = {
  rule: string;
  file: string;
  violations: string[];
  allowed: string[];
  exempt?: string[];
  cwd?: string;
};

export const noDomainWordCases: (options: {
  file: string;
  cwd?: string;
  jsx?: boolean;
  exempt?: string[];
}) => NoDomainWordCase[];
