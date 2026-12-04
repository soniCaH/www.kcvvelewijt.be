// A `"use server"` export is a public POST endpoint, and its TypeScript signature is not checked at
// runtime: the first line of an exported function that takes a parameter calls a decoder
// (`decodeXxx(params)`, `S.decodeUnknownSync(Schema)(params)`) before anything reads it (#3875, #3970).
//
// A selector cannot do this: the decoder must run, so a call inside a nested function
// (`const later = () => decodeParams(p)`) does not count, and esquery cannot tell a nested call from
// a direct one. This rule walks the first statement and stops at every function.
//
// shortcut: it checks that the first statement calls a decoder, not which value it decodes
// (binding the call to the parameter needs scope analysis). `decodeURI` and `decodeURIComponent`
// are not decoders of this kind. `export { a }` and `export default` are not seen.
const MESSAGE =
  '"use server" makes an export a public endpoint: its first line decodes the arguments (`decodeXxx(params)`) before anything reads them (apps/web/CLAUDE.md). Rule: #3970.';

const FUNCTIONS = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);

const isDecoderName = (name) =>
  typeof name === "string" &&
  /^decode/.test(name) &&
  !/^decodeURI(Component)?$/.test(name);

// `decodeX(...)`, `S.decodeX(...)` and `S.decodeX(schema)(...)`.
const calleeName = (callee) => {
  if (callee.type === "Identifier") return callee.name;
  if (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier"
  ) {
    return callee.property.name;
  }
  if (callee.type === "CallExpression") return calleeName(callee.callee);
  return null;
};

export const useServerDecodesFirst = {
  meta: {
    type: "problem",
    schema: [],
    messages: { undecoded: MESSAGE },
  },
  create(context) {
    const { visitorKeys } = context.sourceCode;

    // Does `node` call a decoder that runs with it, so not inside a nested function?
    const decodes = (node) => {
      if (!node || FUNCTIONS.has(node.type)) return false;
      if (
        node.type === "CallExpression" &&
        isDecoderName(calleeName(node.callee))
      ) {
        return true;
      }
      return (visitorKeys[node.type] ?? []).some((key) => {
        const child = node[key];
        return Array.isArray(child) ? child.some(decodes) : decodes(child);
      });
    };

    const checkFunction = (fn) => {
      if (fn.params.length === 0) return;
      if (fn.body.type !== "BlockStatement") {
        if (!decodes(fn.body))
          context.report({ node: fn.body, messageId: "undecoded" });
        return;
      }
      const [first] = fn.body.body;
      if (first && !decodes(first)) {
        context.report({ node: first, messageId: "undecoded" });
      }
    };

    // `const a = async (p) => …`, `= async function (p) …`, and either wrapped in calls.
    const checkInit = (init) => {
      if (!init) return;
      if (
        init.type === "ArrowFunctionExpression" ||
        init.type === "FunctionExpression"
      ) {
        checkFunction(init);
      } else if (init.type === "CallExpression") {
        init.arguments.forEach(checkInit);
      }
    };

    return {
      Program(program) {
        const [directive] = program.body;
        if (directive?.directive !== "use server") return;
        program.body.forEach((statement) => {
          if (statement.type !== "ExportNamedDeclaration") return;
          const { declaration } = statement;
          if (declaration?.type === "FunctionDeclaration")
            checkFunction(declaration);
          if (declaration?.type === "VariableDeclaration") {
            declaration.declarations.forEach(({ init }) => checkInit(init));
          }
        });
      },
    };
  },
};
