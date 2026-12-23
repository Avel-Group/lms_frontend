import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../pages/CourseDetailPageV2.vue", import.meta.url), "utf8");
const hero = component.match(/<!-- Hero Header -->[\s\S]*?<\/section>/)?.[0];
assert.ok(hero, "Public course hero must be present");
const imageSection = hero.split("<!-- Right: Image -->")[1];
assert.ok(imageSection, "Right-hand hero image must be present");
const image = imageSection.match(/<img\b[^>]*>/)?.[0];
assert.ok(image, "Hero img must be present");

function classes(tag) {
  return (tag?.match(/\bclass="([^"]*)"/)?.[1] ?? "").split(/\s+/);
}

test("public course hero displays landscape artwork without cropping, including on hover", () => {
  const frame = imageSection.match(/<div\b[^>]*\bclass="[^"]*\baspect-\[[^"]+"[^>]*>/)?.[0];
  const frameClasses = classes(frame);
  assert.ok(frameClasses.includes("aspect-[16/10]"));
  assert.ok(!frameClasses.includes("aspect-[4/5]"));
  for (const cls of ["rounded-2xl", "overflow-hidden", "p-2", "bg-slate-100", "shadow-2xl"]) {
    assert.ok(frameClasses.includes(cls), `Hero frame must retain ${cls}`);
  }

  const imageClasses = classes(image);
  for (const cls of ["w-full", "h-full", "object-contain"]) {
    assert.ok(imageClasses.includes(cls), `Hero image must use ${cls}`);
  }
  assert.ok(!imageClasses.some(cls => /(?:^|:)object-cover$/.test(cls)));
  assert.ok(!imageClasses.some(cls => /(?:^|:)-?scale(?:-[xy])?-/.test(cls)),
    "Hover must not zoom the artwork beyond the frame");
});

test("public course hero image fits the stacked layout and remains bounded on desktop", () => {
  const layout = hero.match(/<div\b[^>]*\bclass="[^"]*\blg:flex-row\b[^"]*"[^>]*>/)?.[0];
  for (const cls of ["flex-col", "lg:flex-row", "gap-8", "lg:gap-16"]) {
    assert.ok(classes(layout).includes(cls), `Hero layout must use ${cls}`);
  }
  const wrapper = imageSection.match(/<div\b[^>]*>/)?.[0];
  for (const cls of ["w-full", "max-w-[480px]", "lg:w-2/5", "shrink-0", "self-center", "lg:self-start"]) {
    assert.ok(classes(wrapper).includes(cls), `Hero image wrapper must use ${cls}`);
  }
});

test("public course hero preserves its self-hosted image fallback wiring", () => {
  assert.match(image, /\bv-if="!heroFallbackFailed"/);
  assert.match(image, /:src="heroImageFailed \? FALLBACK_IMAGE : handleImagePath\(course\.image\)"/);
  assert.match(image, /@error="onImgError"/);
  assert.match(component, /const FALLBACK_IMAGE = "\/files\/hero_banner_v6\.jpg";/);
  assert.match(component, /return safeImagePath\(path\) \|\| FALLBACK_IMAGE;/);
  assert.match(component, /function resetImageState\(\)/);
  assert.match(component, /\bresetImageState\(\);/);
});
