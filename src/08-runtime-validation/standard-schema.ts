// Standard Schema v1 の型（https://standardschema.dev/）。
// 仕様は「依存を増やさずに済むよう、この型を自分のコードに写してよい」としている。
export type StandardSchemaV1<Input = unknown, Output = Input> = {
  readonly "~standard": StandardSchemaProps<Input, Output>;
};

export type StandardSchemaProps<Input, Output> = {
  readonly version: 1;
  readonly vendor: string;
  readonly validate: (value: unknown) => StandardResult<Output> | Promise<StandardResult<Output>>;
  readonly types?: { readonly input: Input; readonly output: Output } | undefined;
};

export type StandardResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardIssue> };

export type StandardIssue = {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
};

export type ValidateResult<T> = { ok: true; value: T } | { ok: false; messages: string[] };

export async function validate<Output>(
  schema: StandardSchemaV1<unknown, Output>,
  value: unknown,
): Promise<ValidateResult<Output>> {
  const result = await schema["~standard"].validate(value);
  if (result.issues) {
    return { ok: false, messages: result.issues.map(formatIssue) };
  }
  return { ok: true, value: result.value };
}

function formatIssue(issue: StandardIssue): string {
  const path = (issue.path ?? [])
    .map((seg) => String(typeof seg === "object" ? seg.key : seg))
    .join(".");
  return path === "" ? issue.message : `${path}: ${issue.message}`;
}

export const nonEmptyString: StandardSchemaV1<unknown, string> = {
  "~standard": {
    version: 1,
    vendor: "ts-catchup",
    validate: (value) =>
      typeof value === "string" && value.length > 0
        ? { value }
        : { issues: [{ message: "空でない文字列が必要" }] },
  },
};
