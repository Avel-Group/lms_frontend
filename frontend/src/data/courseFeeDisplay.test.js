import { test } from "node:test";
import assert from "node:assert/strict";
import { courseFeeDisplay, courseEnrollmentAlert } from "./courseFeeDisplay.js";

const taxNote = "All applicable taxes are included. The displayed total is the amount you pay.";
const legacy = { paid_course: 1, currency: "INR", course_price: 9900 };

test("OFF retains the original amount, labels and empty note", () => {
	const text = `INR ${(9900).toLocaleString()}`;
	assert.deepEqual(courseFeeDisplay(legacy), { text, label: "Total Fee", note: "" });
	assert.deepEqual(courseFeeDisplay(legacy, "Premium Module"), { text, label: "Premium Module", note: "" });
	assert.equal(courseFeeDisplay({ currency: "USD", course_price: 0 }).text, "USD 0");
	assert.equal(courseFeeDisplay({ currency: "USD" }).text, "USD 0");
	assert.equal(courseFeeDisplay({ currency: "USD", course_price: 12.5 }).text, `USD ${(12.5).toLocaleString()}`);
	assert.deepEqual(courseFeeDisplay({ ...legacy, price_display: null }), courseFeeDisplay(legacy));
});

test("ON renders the exact server formatted GBP and INR totals and tax note", () => {
	for (const formatted of ["GBP 98", "INR 8,579", "GBP 98.00"]) {
		const course = { ...legacy, price_display: {
			formatted, label: "Total Fee", note: taxNote,
			availability: "Local currency enabled", total_minor: 1,
		} };
		const expected = { text: formatted, label: "Total Fee", note: taxNote };
		assert.deepEqual(courseFeeDisplay(course), expected);
		assert.deepEqual(courseFeeDisplay(course, "Premium Module"), expected);
	}
});

test("ON USD fallback overrides both legacy USD and INR and removes only the internal reason", () => {
	for (const [currency, course_price, formatted] of [["USD", 130, "USD 129"], ["INR", 9900, "USD 99"]]) {
		const course = { currency, course_price, price_display: {
			formatted, label: "Total Fee", availability: "USD fallback",
			note: `USD is used for your billing country (US). Reason: country_rule_missing. ${taxNote}`,
		} };
		const before = JSON.stringify(course);
		assert.deepEqual(courseFeeDisplay(course), {
			text: formatted, label: "Total Fee",
			note: `USD is used for your billing country (US). ${taxNote}`,
		});
		assert.equal(JSON.stringify(course), before);
	}
});

test("ON blocked and pending displays never use a legacy fee", () => {
	for (const [availability, label, note] of [
		["Blocked", "Course fee", "Online payment is unavailable for this billing country."],
		["Pending review", "Price pending review", "Online payment is pending review for this billing country."],
	]) {
		const course = { ...legacy, price_display: { formatted: "Price pending review", availability, label, note } };
		const expected = { text: "Price pending review", label, note };
		assert.deepEqual(courseFeeDisplay(course), expected);
		assert.deepEqual(courseFeeDisplay(course, "Premium Module"), expected);
	}
});

test("ON when formatted is empty or missing, no legacy price, label or note is invented", () => {
	for (const price_display of [{ formatted: "", label: "Course fee" }, {}, { formatted: null }, { formatted: 129 }]) {
		assert.deepEqual(courseFeeDisplay({ ...legacy, price_display }), {
			text: "", label: price_display.label || "", note: "",
		});
	}
});

test("machine reason sentences are removed without suppressing visitor-facing wording", () => {
	const fee = (note) => courseFeeDisplay({ ...legacy, price_display: { note } }).note;
	assert.equal(fee("Reason: no_verified_snapshot. Online payment is pending review."), "Online payment is pending review.");
	assert.equal(fee("Online payment is pending review. Reason: country_blocked."), "Online payment is pending review.");
	assert.equal(fee("Reason: country_rule_missing."), "");
	assert.equal(fee("Reason: Your billing address needs review."), "Reason: Your billing address needs review.");
	assert.equal(fee(taxNote), taxNote);
	assert.equal(fee(null), "");
});

const paymentMessage = "This is a premium aviation module. Enrollment requires secure payment.";
const legacyPayment = { status: "payment_required", message: paymentMessage, currency: "INR", price: 9900 };

test("enrolment alert OFF preserves the exact legacy alert for absent or null annual display", () => {
	for (const course of [legacy, { ...legacy, price_display: null }]) {
		assert.equal(courseEnrollmentAlert(course, legacyPayment), `${paymentMessage} Price: INR 9900`);
		assert.equal(courseEnrollmentAlert(course, { ...legacyPayment, currency: "USD", price: 130 }),
			`${paymentMessage} Price: USD 130`);
	}
});

test("enrolment alert ON uses the page's exact GBP price and tax wording", () => {
	const course = { ...legacy, price_display: {
		formatted: "GBP 98.00", label: "Total Fee", note: taxNote, availability: "Local currency enabled",
	} };
	assert.equal(courseEnrollmentAlert(course, legacyPayment), `${paymentMessage}\n\nGBP 98.00\n\n${taxNote}`);
});

test("enrolment alert ON uses annual USD 129 and USD 99, never legacy USD 130 or INR 9900", () => {
	for (const [currency, price, formatted] of [["USD", 130, "USD 129"], ["INR", 9900, "USD 99"]]) {
		const note = `USD is used for your billing country (US). Reason: country_rule_missing. ${taxNote}`;
		const course = { currency, course_price: price, price_display: { formatted, note, availability: "USD fallback" } };
		assert.equal(courseEnrollmentAlert(course, { ...legacyPayment, currency, price }),
			`${paymentMessage}\n\n${formatted}\n\nUSD is used for your billing country (US). ${taxNote}`);
	}
});

test("enrolment alert ON presents blocked and pending unavailability without legacy price or internal reason", () => {
	for (const [availability, code, note] of [
		["Blocked", "country_blocked", "Online payment is unavailable for this billing country."],
		["Pending review", "country_rule_missing", "Online payment is pending review for this billing country."],
	]) {
		const course = { ...legacy, price_display: {
			formatted: "Price pending review", availability, note: `Reason: ${code}. ${note}`,
		} };
		assert.equal(courseEnrollmentAlert(course, legacyPayment), `${paymentMessage}\n\nPrice pending review\n\n${note}`);
	}
});

test("enrolment alert ON with empty or missing formatted price uses only the available customer message or note", () => {
	for (const price_display of [{ formatted: "" }, {}, { formatted: null }, { formatted: 129 }]) {
		assert.equal(courseEnrollmentAlert({ ...legacy, price_display }, legacyPayment), paymentMessage);
	}
	assert.equal(courseEnrollmentAlert({ ...legacy, price_display: {
		formatted: "", note: "Reason: no_verified_snapshot. Online payment is pending review.",
	} }, legacyPayment), `${paymentMessage}\n\nOnline payment is pending review.`);
});

test("enrolment alert ON never reads legacy response currency or price, even when no annual text is available", () => {
	const payment = {
		message: paymentMessage,
		get currency() { throw new Error("Unexpected legacy currency access"); },
		get price() { throw new Error("Unexpected legacy price access"); },
	};
	assert.equal(courseEnrollmentAlert({ price_display: {} }, payment), paymentMessage);
	assert.equal(courseEnrollmentAlert({ price_display: { formatted: "USD 129", note: "Reason: country_rule_missing." } }, payment),
		`${paymentMessage}\n\nUSD 129`);
});
