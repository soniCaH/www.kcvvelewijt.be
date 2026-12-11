import type { ComponentProps } from "react";
import MockLink from "@storybook/nextjs-vite/link.mock";

export * from "@storybook/nextjs-vite/link.mock";

type LinkProps = ComponentProps<typeof MockLink> & {
  transitionTypes?: string[];
};

const Link = ({
  transitionTypes: _transitionTypes,
  ref,
  ...props
}: LinkProps) => <MockLink ref={ref} {...props} />;

export default Link;
