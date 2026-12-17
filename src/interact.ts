import type { Page } from "playwright";
import { safeURL, type Access } from "./browser.js";
// This is opt-in for disposable targets. JavaScript handlers can have effects even on GET.
export async function interact(
	open: () => Promise<Page>,
	url: string,
	a: Access,
	until: number,
	settle: number,
) {
	const links = new Set<string>();
	for (const selector of a.clicks ?? []) {
		const timeout = () => Math.max(1, Math.min(5000, until - Date.now()));
		if (Date.now() >= until) throw Error("TIME_LIMIT");
		const p = await open();
		try {
			await p.goto(url, { waitUntil: "domcontentloaded", timeout: timeout() });
			await p.waitForTimeout(settle);
			const node = p.locator(selector);
			if (!(await node.count())) continue;
			if (
				(await node.count()) !== 1 ||
				!(await node.evaluate(
					(n) =>
						!n.closest("form") &&
						n.matches("a,button:not([form]),[role=button]:not([form])") &&
						!/\b(delete|pay|purchase|submit|logout|sign out|remove)\b/i.test(
							n.textContent ?? "",
						),
				))
			)
				throw Error("UNSAFE_CLICK");
			function watch(page: Page) {
				page.on("framenavigated", (frame) => {
					if (frame === page.mainFrame()) links.add(frame.url());
				});
			}
			watch(p);
			p.context().on("page", watch);
			await node.click({ timeout: timeout() });
			await p.waitForTimeout(settle);
			for (const page of p.context().pages()) links.add(page.url());
		} finally {
			await p.context().close();
		}
	}
	return [...links].filter((s) => s !== url && safeURL(s, a));
}
