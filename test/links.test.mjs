import { test } from "node:test";
import assert from "node:assert/strict";
import { link, target } from "../dist/discovery.js";
test("normalizes relative same-origin URLs only", () => {
	const origin = "https://example.test";
	assert.equal(link("../b", origin + "/c/a", origin), origin + "/b");
	for (const s of [
		"javascript:alert(1)",
		"//example.test.invalid",
		"https://user@example.test/",
		"http://example.test/",
	])
		assert.equal(link(s, origin, origin), undefined);
	assert.throws(() => target("file:///tmp/a"));
});
import { sitemapUrls } from "../dist/sitemap.js";
test("preserves query and fragment after XML decoding", () => {
	const a = "https://example.test/p?a=1&b=2#x";
	assert.deepEqual(
		sitemapUrls(
			"<urlset><url><loc>https://example.test/p?a=1&amp;b=2#x</loc></url></urlset>",
		),
		[a],
	);
	assert.equal(link(a, a, "https://example.test"), a);
	assert.throws(() => sitemapUrls("<!DOCTYPE a><urlset/>"));
});
