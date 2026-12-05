/**
 * A JSX opening-tag reader for the source rules of #3972 (R144, R145). It parses
 * with the TypeScript compiler the repo already installs, so a comment, a `=>`
 * or a `>` inside a string or an expression cannot end a tag early. It reads
 * text, not types: a tag built by a helper or a `React.createElement` call is
 * not seen. A gap: a `className` built from a conditional or a concatenation is read by its
 * literal parts only (a class a hole may add or drop is not seen).
 */
import ts from "typescript";

export interface JsxTag {
  name: string;
  /** Attribute names at the tag's own level; a `{...spread}` is listed as `"..."`. */
  attributes: string[];
  /** The class tokens of the `className` value's literal parts (a template's `${}` holes are skipped). */
  classNames: string[];
}

/** The text of a string literal, or of a template's fixed parts. */
const literalParts = (node: ts.Node): string[] => {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return [node.text];
  }
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
  }
  if (ts.isJsxExpression(node) && node.expression) {
    return literalParts(node.expression);
  }
  return [];
};

const readTag = (
  element: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
): JsxTag => {
  const props = element.attributes.properties;
  return {
    name: element.tagName.getText(),
    attributes: props.flatMap((p) => {
      if (ts.isJsxAttribute(p)) return [p.name.getText()];
      // `{...{ "aria-label": x }}` names its keys; a spread of a variable stays "...".
      if (ts.isObjectLiteralExpression(p.expression)) {
        return p.expression.properties.flatMap((prop) =>
          prop.name
            ? [
                ts.isStringLiteralLike(prop.name)
                  ? prop.name.text
                  : prop.name.getText(),
              ]
            : ["..."],
        );
      }
      return ["..."];
    }),
    classNames: props
      .filter(ts.isJsxAttribute)
      .filter((p) => p.name.getText() === "className" && p.initializer)
      .flatMap((p) => literalParts(p.initializer!))
      .flatMap((part) => part.split(/\s+/u))
      .filter(Boolean),
  };
};

/** Every opening tag whose name is in `names`, in source order. */
export const jsxOpeningTags = (
  code: string,
  names: readonly string[],
): JsxTag[] => {
  // A cheap filter first: most files name none of the tags.
  if (!names.some((n) => code.includes(`<${n}`))) return [];
  const source = ts.createSourceFile(
    "file.tsx",
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: JsxTag[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      names.includes(node.tagName.getText())
    ) {
      found.push(readTag(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};
