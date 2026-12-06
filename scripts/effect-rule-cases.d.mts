/** One rule, proven on bad and good samples at one file; the shape every workspace's `proveRuleCases` takes. */
export type EffectRuleCase = {
  rule: string;
  file: string;
  violations: string[];
  allowed: string[];
  exempt?: string[];
  outOfScope?: string[];
  cwd?: string;
};

export const serviceClass: (name: string, id: string, body?: string) => string;

export const sharedEffectCases: (options: {
  workspace: string;
  file: string;
  targetShape: string;
  outOfScope: string[];
  cwd?: string;
}) => EffectRuleCase[];
