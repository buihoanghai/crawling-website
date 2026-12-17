import { interact } from "./interact.js";
import { safeURL, type Access } from "./browser.js";
import { sitemapUrls } from "./sitemap.js";
import type { Page } from "playwright";
export type Scope = {
	url: string;
	seeds?: string[];
	sitemap?: string;
	settleMs?: number;
	includeHash?: boolean;
	includeQuery?: boolean;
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
	access?: Access,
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
		let next = link(raw, base, root.origin);
		if (next && access && !safeURL(next, access)) {
			errors.add("UNSAFE_LINK");
			return;
		}
		if (next) {
			const u = target(next);
			if (options.includeHash === false) u.hash = "";
			if (options.includeQuery === false) u.search = "";
			next = u.href;
		}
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
	for (const seed of options.seeds ?? []) {
		if (!link(seed, url, root.origin)) errors.add("INVALID_SEED");
		else add(seed, url, 0);
	}
	if (options.sitemap) {
		const u = link(options.sitemap, url, root.origin);
		let p: Page | undefined;
		try {
			if (!u) throw Error();
			p = await open();
			const r = await p.goto(u, {
				waitUntil: "domcontentloaded",
				timeout: timeoutMs,
			});
			if (!r?.ok()) throw Error();
			for (const s of sitemapUrls(await r.text())) add(s, url, 0);
		} catch {
			errors.add("SITEMAP_FAILED");
		} finally {
			await p
				?.context()
				.close()
				.catch(() => {});
		}
	}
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
						if (
							response?.ok() &&
							/html/i.test(response.headers()["content-type"] ?? "")
						)
							await page.waitForTimeout(options.settleMs ?? 350);
						const dest = link(page.url(), address, root.origin);
						if (!dest || (access && !safeURL(dest, access)))
							throw Error("OUT_OF_SCOPE");
						row.finalPath = path(target(dest));
						if (!response?.ok()) row.error = "HTTP_ERROR";
						else if (
							access?.token &&
							row.finalPath !== row.path &&
							/\/(login|sign-in|signin|auth)([/?#]|$)/i.test(row.finalPath)
						)
							row.error = "AUTH_REDIRECT";
						else if (/html/i.test(response.headers()["content-type"] ?? "")) {
							children = await page
								.locator("a[href],area[href]")
								.evaluateAll((nodes) =>
									nodes.map((n) => (n as HTMLAnchorElement).href),
								);
							if (access?.clicks?.length)
								children.push(
									...(await interact(
										open,
										address,
										access,
										until,
										options.settleMs ?? 350,
									)),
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
				if (row.finalPath && row.finalPath !== row.path)
					add(row.finalPath, root.origin, depth + 1);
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
