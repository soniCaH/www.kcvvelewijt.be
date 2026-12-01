#!/usr/bin/env perl -0pi
# SPIKE #3942 — the rename-only pass, v3 -> v4. Throwaway. Run:
#   perl -0pi spike/effect4-rename.pl $(git ls-files 'apps/api/src/**/*.ts')
# It is a text pass: it does NOT touch `.left` / `.right` reads, `Effect.partition`
# order, HttpApi builders, or anything whose shape changes.

# services
s/extends Context\.Tag\(\s*("[^"]+"),?\s*\)<\s*(\w+),\s*([^>]+?),?\s*>\(\)/extends Context.Service<$2, $3>()($1)/g;
s/Context\.Tag\.Service<(?:typeof )?(\w+)>/$1\["Service"\]/g;
# errors
s/\bEffect\.catchAll\b(?!Cause|Defect)/Effect.catch/g;
s/\bEffect\.catchAllCause\b/Effect.catchCause/g;
s/\bEffect\.catchAllDefect\b/Effect.catchDefect/g;
s/\bEffect\.either\b/Effect.result/g;
s/\bEither\.isLeft\b/Result.isFailure/g;
s/\bEither\.isRight\b/Result.isSuccess/g;
s/\bEither\.left\b/Result.fail/g;
s/\bEither\.right\b/Result.succeed/g;
s/\bEither\.Either\b/Result.Result/g;
s/(import (?:type )?\{[^}]*?)\bEither\b([^}]*\} from "effect")/$1Result$2/g;
s/\bEffect\.zipRight\b/Effect.andThen/g;
# schema
s/\bS\.decodeUnknown\(/S.decodeUnknownEffect(/g;
s/\bS\.decode\(/S.decodeEffect(/g;
s/\bS\.encode\(/S.encodeEffect(/g;
s/\bS\.decodeUnknownEither\b/S.decodeUnknownResult/g;
s/\bS\.parseJson\(\)/S.fromJsonString(S.Unknown)/g;
s/\bS\.parseJson\(/S.fromJsonString(/g;
s/\bS\.(minLength|maxLength|pattern|greaterThan|greaterThanOrEqualTo|lessThan|lessThanOrEqualTo)\(([^()]*)\)/"S.check(S.is".ucfirst($1)."($2))"/ge;
s/\bS\.int\(\)/S.check(S.isInt())/g;
s/\bS\.between\(([^,()]+),\s*([^()]+)\)/S.check(S.isBetween({ minimum: $1, maximum: $2 }))/g;
s/\bS\.Literal\(\s*((?:"[^"]*"\s*,\s*)+"[^"]*"),?\s*\)/S.Literals([$1])/g;
s/\bS\.Record\(\{\s*key:\s*([^,]+),\s*value:\s*((?:[^{}]|\{[^{}]*\})+?),?\s*\}\)/S.Record($1, $2)/g;
# Either -> Result field reads. Only safe in a file where `.left`/`.right`
# means an Either (true for apps/api; NOT true for apps/web, which has CSS
# and layout code). Guarded: the file must use Result.
if (/\bResult\b/ || /Effect\.result\b/) {
  s/\.left\b(?!\()/.failure/g;
  s/\.right\b(?!\()/.success/g;
  s/(_tag\s*(?:===|!==)\s*)"Left"/$1"Failure"/g;
  s/(_tag\s*(?:===|!==)\s*)"Right"/$1"Success"/g;
  s/(_tag\)\.toBe\()"Left"/$1"Failure"/g;
  s/(_tag\)\.toBe\()"Right"/$1"Success"/g;
}
# second batch (found while migrating apps/api)
s/\bS\.Schema<(\w+), (\w+)>/S.Codec<$1, $2>/g;
s/\bS\.Union\((?!\[)((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*)\)/S.Union([$1])/g;
s/(Schedule\.exponential\([^)]*\))\.pipe\(\s*Schedule\.jittered,\s*Schedule\.intersect\((Schedule\.recurs\(\d+\))\),?\s*\)/Schedule.max([$1.pipe(Schedule.jittered), $2])/g;
s/\bEffect\.makeSemaphore\(/Semaphore.make(/g;
s/Effect\.withConfigProvider\(/Effect.provideService(ConfigProvider.ConfigProvider, /g;
s/ConfigProvider\.fromJson\(/ConfigProvider.fromUnknown(/g;
s/\bConfigError\.ConfigError\b/Config.ConfigError/g;
# third batch (found by RUNNING the apps/api tests; the compiler was silent)
# 1. A ConfigProvider handed over with Layer.provide reaches only the layer
#    BUILD in v4, not a config read inside a service method. Our config is
#    read per call, so the env layer must be merged, not just provided.
s/Layer\.provide\(((?:\w*[eE]nv\w*|WorkerEnvLive|makeTestEnvLayer|testEnvLayer)(?:\((?:[^()]|\([^()]*\))*\))?)\)/Layer.provideMerge($1)/g;
# 2. logging
s/Logger\.replace\(\s*Logger\.defaultLogger,\s*((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*?),?\s*\)/Logger.layer([$1])/g;
s/\blogLevel\.(?:_tag|label)\b/logLevel/g;
s/\bCause\.failureOption\b/Cause.findErrorOption/g;
s/\bConfig\.string\(/Config.String(/g;
s/\bConfig\.redacted\(/Config.Redacted(/g;
# 3. Either shapes inside test matchers
if (/\bResult\b/ || /Effect\.result\b/) {
  s/\{\s*left:/{ failure:/g; s/\{\s*right:/{ success:/g;
  s/_tag: "Left"/_tag: "Failure"/g; s/_tag: "Right"/_tag: "Success"/g;
}
# 4. a file that now names ConfigProvider must import it
if (/\bConfigProvider\./ && !/import[^;]*\bConfigProvider\b[^;]*from "effect"/s) {
  s/import \{([^}]*)\} from "effect";/my $i=$1; $i =~ s{^(\s*)}{$1ConfigProvider, }; "import {$i} from \"effect\";"/e;
}
# fourth batch (found while migrating apps/web)
s/\bEither\.(getOrThrowWith|getOrUndefined|getOrElse|getOrNull|getOrThrow|match|map|mapLeft)\b/Result.$1/g;
s/\bS\.nonEmptyString\(\)/S.check(S.isNonEmpty())/g;
s/\bParseResult\.ParseError\b/S.SchemaError/g;
s/\bParseResult\.ArrayFormatter\.formatErrorSync\((\w+)\)/SchemaIssue.makeFormatterStandardSchemaV1()($1.issue).issues/g;
s/(import (?:type )?\{[^}]*?)\bParseResult\b([^}]*\} from "effect")/$1SchemaIssue$2/g;
s/\.pipe\(S\.omit\(((?:"[^"]*",?\s*)+)\)\)/.mapFields(Struct.omit([$1]))/g;
