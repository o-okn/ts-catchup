export type ParamNames<Path extends string> = Path extends `${string}:${infer Param}/${infer Rest}`
  ? Param | ParamNames<`/${Rest}`>
  : Path extends `${string}:${infer Param}`
    ? Param
    : never;

export type RouteParams<Path extends string> = {
  [K in ParamNames<Path>]: string;
};

function hasParams<Path extends string>(
  pattern: Path,
  params: Record<string, string>,
): params is RouteParams<Path> {
  return pattern
    .split("/")
    .filter((seg) => seg.startsWith(":"))
    .every((seg) => seg.slice(1) in params);
}

export function matchRoute<Path extends string>(
  pattern: Path,
  path: string,
): RouteParams<Path> | undefined {
  const patternSegs = pattern.split("/");
  const pathSegs = path.split("/");
  if (patternSegs.length !== pathSegs.length) {
    return undefined;
  }

  const params: Record<string, string> = {};
  for (const [i, seg] of patternSegs.entries()) {
    const actual = pathSegs[i];
    if (actual === undefined) {
      return undefined;
    }
    if (seg.startsWith(":")) {
      params[seg.slice(1)] = decodeURIComponent(actual);
    } else if (seg !== actual) {
      return undefined;
    }
  }

  return hasParams(pattern, params) ? params : undefined;
}

export function buildPath<Path extends string>(pattern: Path, params: RouteParams<Path>): string {
  const values: Record<string, string> = params;
  return pattern
    .split("/")
    .map((seg) => {
      if (!seg.startsWith(":")) {
        return seg;
      }
      const value = values[seg.slice(1)];
      if (value === undefined) {
        throw new Error(`missing param: ${seg.slice(1)}`);
      }
      return encodeURIComponent(value);
    })
    .join("/");
}
