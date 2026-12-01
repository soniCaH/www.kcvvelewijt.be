import { type Schema, SchemaIssue } from "effect";

/**
 * The failing paths of a decode, never its message: a decode error message
 * embeds the offending value, which here can be a captain's name or e-mail.
 */
export const parseErrorPaths = (error: Schema.SchemaError): string =>
  SchemaIssue.makeFormatterStandardSchemaV1()(error.issue)
    .issues.map((issue) => issue.path?.join(".") || "(root)")
    .join(", ");
