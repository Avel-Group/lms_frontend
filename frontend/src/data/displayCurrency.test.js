import { test } from "node:test";
import assert from "node:assert/strict";
import { getDisplayCurrency, setDisplayCurrency, withDisplayCurrency, priceText, priceNote, currencyOptions, legacyPriceText } from "./displayCurrency.js";

function memory() {
	const m = new Map();
	return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test("switch off: no price_display means the legacy text, unchanged", () => {
	const course = { currency: "INR", course_price: 9900 };
	assert.equal(priceText(course), legacyPriceText(course));
	assert.equal(priceText(course), `INR ${(9900).toLocaleString()}`);
	assert.equal(priceNote(course), "");
	assert.deepEqual(currencyOptions(course), []);
});
test("price book on: the server's formatted amount is shown verbatim", () => {
	const course = { currency: "INR", course_price: 9900, price_display: { formatted: "GBP 74.99", note: null, options: ["USD", "GBP"] } };
	assert.equal(priceText(course), "GBP 74.99");
	assert.deepEqual(currencyOptions(course), ["USD", "GBP"]);
});
test("display currency kept in session storage and sent as a query parameter", () => {
	const s = memory();
	assert.equal(getDisplayCurrency(s), "");
	setDisplayCurrency("JPY", s);
	assert.equal(getDisplayCurrency(s), "JPY");
	assert.equal(withDisplayCurrency("/api/x?course_id=a", "JPY"), "/api/x?course_id=a&display_currency=JPY");
	assert.equal(withDisplayCurrency("/api/x", "JPY"), "/api/x?display_currency=JPY");
	assert.equal(withDisplayCurrency("/api/x", ""), "/api/x");
	setDisplayCurrency("bad<script>", s);
	assert.equal(getDisplayCurrency(s), "");
});
