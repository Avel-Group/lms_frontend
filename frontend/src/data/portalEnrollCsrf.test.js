import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { courseEnrollmentAlert } from "./courseFeeDisplay.js";

// Execute the actual script-setup handler with stubbed browser/renderer state.
// No Vue mount, network connection, or additional test dependency is needed.
const component = readFileSync(new URL("../pages/app/CourseDetail.vue", import.meta.url), "utf8");
const handler = component.match(/^async function handleAction\(\) \{[\s\S]*?^\}/m);
assert.ok(handler, "Portal handleAction must be present");

const courseId = "faa-private-pilot-license";
const payment = {
	status: "payment_required",
	message: "This is a premium aviation module. Enrollment requires secure payment.",
	currency: "USD",
	price: 130,
};

async function invoke({
	token, courseData = { is_enrolled: false }, user = "student@example.invalid", response = payment,
} = {}) {
	const course = { value: { ...courseData } };
	const enrolling = { value: false };
	const window = { location: { href: "" } };
	if (token !== undefined) window.csrf_token = token;
	const requests = [], redirects = [], alerts = [], errors = [];
	await runInNewContext(handler[0] + "\nhandleAction()", {
		window, course, courseId, enrolling, user: { value: user },
		courseEnrollmentAlert,
		router: { push: path => redirects.push(path) },
		alert: message => alerts.push(message),
		console: { error: (...args) => errors.push(args) },
		fetch: async (url, options) => {
			requests.push({ url, options, enrolling: enrolling.value });
			return { json: async () => ({ message: response }) };
		},
	});
	assert.equal(enrolling.value, false);
	assert.deepEqual(errors, []);
	return { course: course.value, requests, redirects, alerts, location: window.location.href };
}

function assertEnrolPost(result, token) {
	assert.equal(result.requests.length, 1);
	const { url, options, enrolling } = result.requests[0];
	assert.equal(url, `/api/method/lms.lms.v2_api.enroll_in_course?course_id=${courseId}`);
	assert.equal(options.method, "POST");
	assert.equal(options.headers?.["X-Frappe-CSRF-Token"], token);
	assert.equal(options.headers?.["Content-Type"], "application/json");
	assert.equal(options.credentials, undefined); // default same-origin credentials
	assert.equal(options.body, undefined);
	assert.equal(enrolling, true);
}

test("signed-in portal paid enrol POST uses the injected CSRF token and preserves the annual alert", async () => {
	const courseData = { is_enrolled: false, price_display: {
		formatted: "USD 129", note: "Reason: country_rule_missing. All applicable taxes are included.",
	} };
	const result = await invoke({ token: "test-session-csrf-token", courseData });
	assertEnrolPost(result, "test-session-csrf-token");
	assert.deepEqual(result.alerts, [payment.message + "\n\nUSD 129\n\nAll applicable taxes are included."]);
	assert.equal(result.course.is_enrolled, false);
	assert.deepEqual(result.redirects, []);
	assert.equal(result.location, "");
});

test("portal enrol POST uses the existing None fallback for a missing or empty CSRF token", async () => {
	for (const token of [undefined, null, ""]) {
		const result = await invoke({ token });
		assertEnrolPost(result, "None");
		assert.deepEqual(result.alerts, [payment.message + " Price: USD 130"]);
	}
});

test("portal enrol POST preserves the pending-price alert without a legacy price", async () => {
	const result = await invoke({ token: "test-token", courseData: { is_enrolled: false, price_display: {
		formatted: "Price pending review", note: "Reason: country_blocked. Online payment is unavailable.",
	} } });
	assertEnrolPost(result, "test-token");
	assert.deepEqual(result.alerts, [payment.message + "\n\nPrice pending review\n\nOnline payment is unavailable."]);
	assert.deepEqual(result.redirects, []);
});

test("portal free-course success still marks enrolled and redirects to its learning page", async () => {
	const result = await invoke({ token: "test-token", response: { status: "success" } });
	assertEnrolPost(result, "test-token");
	assert.equal(result.course.is_enrolled, true);
	assert.deepEqual(result.redirects, [`/portal/learn/${courseId}`]);
	assert.deepEqual(result.alerts, []);
});

test("portal guest and already-enrolled branches retain their redirects without posting", async () => {
	const guest = await invoke({ user: "Guest" });
	assert.deepEqual(guest.requests, []);
	assert.equal(guest.location, "/login");

	const enrolled = await invoke({ courseData: { is_enrolled: true } });
	assert.deepEqual(enrolled.requests, []);
	assert.deepEqual(enrolled.redirects, [`/portal/learn/${courseId}`]);
});
