// Annual price book (staging prototype): display currency and price text.
// The public site calls the API cross-origin, so the visitor's choice is kept
// in sessionStorage and sent as ?display_currency=, never in a cookie. With the
// price book switched off the API sends no price_display and the legacy text
// is shown exactly as before.
export const DISPLAY_CURRENCY_KEY = "cf_display_currency";

function store() {
	try {
		return typeof window !== "undefined" ? window.sessionStorage : null;
	} catch (e) {
		return null;
	}
}

export function getDisplayCurrency(storage = store()) {
	const value = (storage && storage.getItem(DISPLAY_CURRENCY_KEY)) || "";
	return /^[A-Z]{3}$/.test(value) ? value : "";
}

export function setDisplayCurrency(code, storage = store()) {
	if (!storage) return;
	if (code && /^[A-Z]{3}$/.test(code)) storage.setItem(DISPLAY_CURRENCY_KEY, code);
	else storage.removeItem(DISPLAY_CURRENCY_KEY);
}

export function withDisplayCurrency(url, code = getDisplayCurrency()) {
	if (!code) return url;
	return `${url}${url.includes("?") ? "&" : "?"}display_currency=${encodeURIComponent(code)}`;
}

export function legacyPriceText(course) {
	return `${course?.currency ?? ""} ${(course?.course_price || 0).toLocaleString()}`;
}

export function priceText(course) {
	return course?.price_display?.formatted || legacyPriceText(course);
}

export function priceNote(course) {
	return course?.price_display?.note || "";
}

export function currencyOptions(course) {
	const options = course?.price_display?.options;
	return Array.isArray(options) ? options : [];
}
