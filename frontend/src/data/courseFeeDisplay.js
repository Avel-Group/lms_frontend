// The annual price is a server-decided, tax-inclusive display string.
// Never derive it from numeric fields or fall back to legacy pricing when
// an annual display exists (including a pending or empty display).
export function courseFeeDisplay(course, legacyLabel = "Total Fee") {
	const display = course?.price_display;
	if (display == null) {
		return {
			text: `${course?.currency ?? ""} ${(course?.course_price || 0).toLocaleString()}`,
			label: legacyLabel,
			note: "",
		};
	}

	return {
		text: typeof display.formatted === "string" ? display.formatted : "",
		label: typeof display.label === "string" ? display.label : "",
		// The backend's USD fallback note includes a machine-readable reason
		// sentence. Remove that sentence only, not the billing or tax wording.
		note: typeof display.note === "string"
			? display.note.replace(/\bReason:\s*[a-z0-9_-]+\.(?=\s|$)\s*/gi, "").trim()
			: "",
	};
}

// The enrol endpoint returns the stored legacy price, even for annual courses.
// Use the same display as the course page, preserving the OFF alert verbatim.
export function courseEnrollmentAlert(course, payment) {
	if (course?.price_display == null) {
		return `${payment.message} Price: ${payment.currency} ${payment.price}`;
	}
	const { text, note } = courseFeeDisplay(course);
	return [payment.message, text, note].filter(Boolean).join("\n\n");
}
