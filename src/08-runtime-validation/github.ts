import { z } from "zod";

export const RepoSchema = z.object({
  full_name: z.string().regex(/^[^/]+\/[^/]+$/),
  stargazers_count: z.number().int().nonnegative(),
  topics: z.array(z.string()),
  license: z.object({ spdx_id: z.string() }).nullable(),
  pushed_at: z.iso.datetime(),
});

export type Repo = z.infer<typeof RepoSchema>;

export type Fetch = (url: string) => Promise<Response>;

export class RepoFetchError extends Error {
  override name = "RepoFetchError";
}

export async function fetchRepo(
  owner: string,
  repo: string,
  fetchFn: Fetch = fetch,
): Promise<Repo> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const res = await fetchFn(url);
  if (!res.ok) {
    throw new RepoFetchError(`GET ${url}: ${res.status}`);
  }
  const body: unknown = await res.json();
  const parsed = RepoSchema.safeParse(body);
  if (!parsed.success) {
    throw new RepoFetchError(`GET ${url}: unexpected response\n${z.prettifyError(parsed.error)}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}
