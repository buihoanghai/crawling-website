import type { Page } from "playwright";
export type Scope = {
	url: string;
	maxDepth?: number;
	maxPages?: number;
	concurrency?: number;
	timeoutMs?: number;
	maxDurationMs?: number;
};
export type Entry = {
	path: string;
	depth: number;
	status: number | null;
	finalPath?: string;
	error?: string;
};
export function target(s: string) {
	const u = new URL(s);
	if (
		!["http:", "https:"].includes(u.protocol) ||
		u.username ||
		u.password ||
		u.href.length > 4096
	)
		throw Error("INVALID_URL");
	return u;
}
export function path(u: URL) {
	return u.pathname + u.search + u.hash;
}
export function link(value: string, base: string, origin: string) {
	try {
		const u = target(new URL(value, base).href);
		if (u.origin === origin && !u.pathname.startsWith("//")) return u.href;
	} catch {}
	return undefined;
}
export async function discover(
	options: Scope,
	open: () => Promise<Page>,
	signal?: AbortSignal,
) {
	const {
		url,
		maxDepth = 10,
		maxPages = 1000,
		concurrency = 4,
		timeoutMs = 30000,
		maxDurationMs = 180000,
	} = options;
	const root = target(url);
	const pending: string[] = [];
	const known = new Set<string>();
	const errors = new Set<string>();
	const urls: Entry[] = [];
	const until = Date.now() + maxDurationMs;
	function add(raw: string, base: string, depth: number) {
		const next = link(raw, base, root.origin);
		if (!next || known.has(next)) return;
		if (depth > maxDepth) {
			errors.add("DEPTH_LIMIT");
			return;
		}
		if (known.size >= maxPages) {
			errors.add("PAGE_LIMIT");
			return;
		}
		known.add(next);
		pending.push(next);
	}
	add(url, url, 0);
	for (let depth = 0; pending.length; depth++) {
		const batch = pending.splice(0);
		for (let i = 0; i < batch.length; i += concurrency) {
			if (signal?.aborted || Date.now() >= until) {
				errors.add("INTERRUPTED");
				pending.length = 0;
				break;
			}
			const results = await Promise.all(
				batch.slice(i, i + concurrency).map(async (address) => {
					const row: Entry = {
						path: path(target(address)),
						depth,
						status: null,
					};
					let page: Page | undefined;
					let children: string[] = [];
					try {
						page = await open();
						const response = await page.goto(address, {
							waitUntil: "domcontentloaded",
							timeout: Math.max(1, Math.min(timeoutMs, until - Date.now())),
						});
						row.status = response?.status() ?? null;
						const dest = link(page.url(), address, root.origin);
						if (!dest) throw Error("OUT_OF_SCOPE");
						row.finalPath = path(target(dest));
						if (!response?.ok()) row.error = "HTTP_ERROR";
						else if (/html/i.test(response.headers()["content-type"] ?? "")) {
							await page.waitForTimeout(250);
							children = await page
								.locator("a[href],area[href]")
								.evaluateAll((nodes) =>
									nodes.map((n) => (n as HTMLAnchorElement).href),
								);
						}
					} catch {
						row.error = "NAVIGATION_FAILED";
					} finally {
						await page
							?.context()
							.close()
							.catch(() => {});
					}
					return { row, children };
				}),
			);
			for (const { row, children } of results) {
				urls.push(row);
				if (row.error) errors.add(row.error);
				for (const s of children) add(s, root.href, depth + 1);
			}
		}
	}
	return {
		schemaVersion: 1 as const,
		complete: errors.size === 0,
		discovered: urls.length,
		urls,
		errors: [...errors],
	};
}
