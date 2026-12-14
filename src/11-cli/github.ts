import { z } from "zod";

export const IssueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  labels: z.array(z.object({ name: z.string() })),
  pull_request: z.object({}).optional(),
});

export type Issue = z.infer<typeof IssueSchema>;

const IssuesPageSchema = z.array(IssueSchema);

export type Fetch = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<Response>;

export type IssueState = "open" | "closed" | "all";

export type PageRequest = {
  owner: string;
  repo: string;
  state: IssueState;
  page: number;
  perPage: number;
  token?: string | undefined;
};

export type Page = {
  issues: Issue[];
  lastPage: number;
};

export class GitHubError extends Error {
  override name = "GitHubError";
}

export function issuesUrl(req: PageRequest, baseUrl = "https://api.github.com"): string {
  const url = new URL(
    `/repos/${encodeURIComponent(req.owner)}/${encodeURIComponent(req.repo)}/issues`,
    baseUrl,
  );
  url.searchParams.set("state", req.state);
  url.searchParams.set("per_page", String(req.perPage));
  url.searchParams.set("page", String(req.page));
  return url.toString();
}

export async function fetchIssuesPage(
  fetchFn: Fetch,
  req: PageRequest,
  signal: AbortSignal,
): Promise<Page> {
  const url = issuesUrl(req);
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
  };
  if (req.token) {
    headers.authorization = `Bearer ${req.token}`;
  }

  const res = await fetchFn(url, { signal, headers });
  if (!res.ok) {
    throw new GitHubError(`GET ${url}: ${res.status} ${res.statusText}`);
  }
  const body: unknown = await res.json();
  const parsed = IssuesPageSchema.safeParse(body);
  if (!parsed.success) {
    throw new GitHubError(`GET ${url}: unexpected response\n${z.prettifyError(parsed.error)}`, {
      cause: parsed.error,
    });
  }
  return { issues: parsed.data, lastPage: lastPageOf(res.headers.get("link"), req.page) };
}

// Link: <https://api.github.com/...&page=5>; rel="last", ... から最後のページ番号を取る。
export function lastPageOf(link: string | null, current: number): number {
  if (link === null) {
    return current;
  }
  for (const part of link.split(",")) {
    const match = /<([^>]+)>;\s*rel="last"/.exec(part);
    const page = match?.[1] ? new URL(match[1]).searchParams.get("page") : null;
    if (page !== null && /^\d+$/.test(page)) {
      return Number(page);
    }
  }
  return current;
}
