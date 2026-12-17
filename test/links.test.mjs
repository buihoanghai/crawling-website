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
