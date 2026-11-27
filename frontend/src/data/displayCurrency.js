// Display preferences never control the payable amount. The server decides
// billing currency, net, tax and total. Missing price_display is the legacy path.
export const DISPLAY_CURRENCY_KEY = "cf_display_currency";
const deniedStores = new WeakSet();
let requestedSelection = null;

function store() {
	try {
		return typeof window !== "undefined" ? window.sessionStorage : null;
	} catch (_) {
		return null;
	}
}

function deny(storage) {
	if (storage && (typeof storage === "object" || typeof storage === "function")) deniedStores.add(storage);
}

export function getDisplayCurrency(storage = store()) {
	if (!storage || deniedStores.has(storage)) return "";
	try {
		const value = storage.getItem(DISPLAY_CURRENCY_KEY) || "";
		return /^[A-Z]{3}$/.test(value) ? value : "";
	} catch (_) {
		deny(storage);
		return "";
	}
}

export function setDisplayCurrency(code, storage = store()) {
	if (!storage) return "";
	const value = /^[A-Z]{3}$/.test(code || "") ? code : "";
	try {
		if (value) storage.setItem(DISPLAY_CURRENCY_KEY, value);
		else storage.removeItem(DISPLAY_CURRENCY_KEY);
		deniedStores.delete(storage);
		return value;
	} catch (_) {
		// A failed clear/write must not expose an older stored selection again.
		deny(storage);
		return "";
	}
}

// An annual selector may trigger a fetch whose loading code clears the old
// course ref. Keep that one explicit intent until its next API URL is built.
export function requestDisplaySelection(code) {
	requestedSelection = /^[A-Z]{3}$/.test(code || "") ? code : "";
}

export function withDisplayCurrency(url, code, annualEnabled = false) {
	// Do not even read storage for the OFF/unknown path. The initial request
	// uses the original URL; a selector mounts only after an annual response.
	if (!annualEnabled && requestedSelection === null) return url;
	const explicit = requestedSelection;
	requestedSelection = null;
	const selected = explicit !== null ? explicit : (code === undefined ? getDisplayCurrency() : code);
	const value = /^[A-Z]{3}$/.test(selected || "") ? selected : "";
	// Explicit empty means "My country" and overrides any old server cookie.
	// Omission alone means the server may use a cookie. Replace, never append
	// a duplicate parameter, so precedence cannot depend on parser behaviour.
	const hashAt = url.indexOf("#");
	const hash = hashAt < 0 ? "" : url.slice(hashAt);
	const main = hashAt < 0 ? url : url.slice(0, hashAt);
	const queryAt = main.indexOf("?");
	const path = queryAt < 0 ? main : main.slice(0, queryAt);
	const query = new URLSearchParams(queryAt < 0 ? "" : main.slice(queryAt + 1));
	query.set("display_currency", value);
	return `${path}?${query.toString()}${hash}`;
}

export function legacyPriceText(course) {
	return `${course?.currency ?? ""} ${(course?.course_price || 0).toLocaleString()}`;
}

export function priceText(course) {
	return course?.price_display?.formatted || legacyPriceText(course);
}

export function priceLabel(course) {
	if (!course?.price_display) return "Total Fee";
	return course.price_display.label || (course.price_display.tax_known ? "Total Fee" : "Course fee");
}

export function priceNote(course) {
	return course?.price_display?.note || "";
}

export function currencyOptions(course) {
	const options = course?.price_display?.options;
	return Array.isArray(options) ? options : [];
}
