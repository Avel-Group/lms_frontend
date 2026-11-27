import { test } from "node:test";
import assert from "node:assert/strict";
import { DISPLAY_CURRENCY_KEY, getDisplayCurrency, setDisplayCurrency, withDisplayCurrency, requestDisplaySelection, priceText, priceLabel, priceNote, currencyOptions, legacyPriceText } from "./displayCurrency.js";

function memory() {
	const m = new Map();
	return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test("OFF and India without price_display retain exact legacy text and label", () => {
	const course = { currency: "INR", course_price: 9900 };
	assert.equal(priceText(course), legacyPriceText(course));
	assert.equal(priceText(course), `INR ${(9900).toLocaleString()}`);
	assert.equal(priceLabel(course), "Total Fee");
	assert.equal(priceNote(course), "");
	assert.deepEqual(currencyOptions(course), []);
});

test("taxable UK headline uses server gross verbatim with Total Fee label", () => {
	const course = { price_display: { formatted: "GBP 119.99", label: "Total Fee", tax_known: true, net_minor: 9999, tax_minor: 2000, total_minor: 11999, options: ["USD", "GBP"] } };
	assert.equal(priceText(course), "GBP 119.99");
	assert.equal(priceLabel(course), "Total Fee");
	assert.deepEqual(currencyOptions(course), ["USD", "GBP"]);
});

test("unknown treatment and selected display prices do not falsely claim Total Fee", () => {
	assert.equal(priceLabel({ price_display: { formatted: "USD 99.00", tax_known: false } }), "Course fee");
	assert.equal(priceText({ price_display: { formatted: "Price pending review", label: "Price pending review" }, course_price: 99, currency: "USD" }), "Price pending review");
	assert.equal(priceLabel({ price_display: { tax_known: true, label: "Estimated total in selected currency" } }), "Estimated total in selected currency");
});

test("session selection persists for reload/navigation and explicit clear overrides a stale cookie", () => {
	const s = memory();
	assert.equal(getDisplayCurrency(s), "");
	assert.equal(setDisplayCurrency("JPY", s), "JPY");
	assert.equal(getDisplayCurrency(s), "JPY");
	assert.equal(withDisplayCurrency("/api/x?course_id=a", getDisplayCurrency(s), true), "/api/x?course_id=a&display_currency=JPY");
	assert.equal(setDisplayCurrency("", s), "");
	assert.equal(withDisplayCurrency("/api/x", getDisplayCurrency(s), true), "/api/x?display_currency=");
	assert.equal(withDisplayCurrency("/api/x?display_currency=JPY#price", "", true), "/api/x?display_currency=#price");
});

test("OFF preserves URL exactly and never reads browser storage", () => {
	const old = globalThis.window;
	globalThis.window = Object.defineProperty({}, "sessionStorage", { get() { throw new Error("must not read"); } });
	try {
		assert.equal(withDisplayCurrency("/api/x?course_id=a%20b"), "/api/x?course_id=a%20b");
		assert.equal(withDisplayCurrency("/api/x", "JPY", false), "/api/x");
	} finally { globalThis.window = old; }
});

test("denial of sessionStorage property or getItem falls back to no preference", () => {
	const old = globalThis.window;
	globalThis.window = Object.defineProperty({}, "sessionStorage", { get() { throw new Error("denied"); } });
	try { assert.equal(getDisplayCurrency(), ""); assert.equal(setDisplayCurrency("JPY"), ""); }
	finally { globalThis.window = old; }
	assert.equal(getDisplayCurrency({ getItem() { throw new Error("denied"); } }), "");
});

test("setItem denial suppresses a stale readable preference", () => {
	const s = memory(); s.setItem(DISPLAY_CURRENCY_KEY, "JPY");
	s.setItem = () => { throw new Error("quota"); };
	assert.equal(setDisplayCurrency("EUR", s), "");
	assert.equal(getDisplayCurrency(s), "");
});

test("removeItem denial cannot resurrect a stale preference after My country", () => {
	const s = memory(); s.setItem(DISPLAY_CURRENCY_KEY, "JPY");
	s.removeItem = () => { throw new Error("denied"); };
	assert.equal(setDisplayCurrency("", s), "");
	assert.equal(getDisplayCurrency(s), "");
	assert.equal(withDisplayCurrency("/api/x", getDisplayCurrency(s), true), "/api/x?display_currency=");
});

test("invalid preferences clear safely and cannot inject query or markup", () => {
	const s = memory();
	setDisplayCurrency("bad<script>", s);
	assert.equal(getDisplayCurrency(s), "");
	assert.equal(withDisplayCurrency("/api/x", "USD&x=1", true), "/api/x?display_currency=");
});

test("independent tabs retain independent preferences", () => {
	const a = memory(), b = memory();
	setDisplayCurrency("JPY", a); setDisplayCurrency("EUR", b);
	assert.equal(getDisplayCurrency(a), "JPY");
	assert.equal(getDisplayCurrency(b), "EUR");
	setDisplayCurrency("", a);
	assert.equal(getDisplayCurrency(b), "EUR");
});


test("explicit annual selector action survives clearing the old course during loading and is consumed once", () => {
	requestDisplaySelection("JPY");
	assert.equal(withDisplayCurrency("/api/x", undefined, false), "/api/x?display_currency=JPY");
	assert.equal(withDisplayCurrency("/api/x", undefined, false), "/api/x");
	requestDisplaySelection("");
	assert.equal(withDisplayCurrency("/api/x", undefined, false), "/api/x?display_currency=");
});
