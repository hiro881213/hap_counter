import * as v from 'valibot';

type SyncSchema = v.BaseSchema<unknown, unknown, v.BaseIssue<unknown>>;

/** 値を schema の形として読み取る。形が違う場合は、最初に違った項目の場所（data.0.name など）を message に添えてエラーにする。 */
export function parseShape<const Schema extends SyncSchema>(
  schema: Schema,
  value: unknown,
  message: string,
): v.InferOutput<Schema> {
  const { success, output, issues } = v.safeParse(schema, value, { abortEarly: true });
  if (success) return output;
  const path = v.getDotPath(issues[0]);
  throw new Error(path ? `${message}（${path}）` : message);
}
