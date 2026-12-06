declare module "*.css";

declare module "*.mdx" {
  import type { ComponentType } from "react";
  const MDXComponent: ComponentType;
  export default MDXComponent;
}

interface Window {
  dataLayer?: (
    Record<string, unknown> | IArguments | ((this: { reset(): void }) => void)
  )[];
  /** Defined by the consent-default inline script of `tag-manager-scripts.tsx`; absent in preview mode. */
  gtag?: (...args: unknown[]) => void;
}
