<template>
  <div v-if="options.length > 1" class="flex flex-wrap items-center gap-2 text-sm text-slate-600" data-testid="currency-selector">
    <label for="cf-display-currency" class="font-semibold">Show prices in</label>
    <select id="cf-display-currency" class="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm" :value="current" @change="choose($event.target.value)">
      <option value="">My country</option>
      <option v-for="code in options" :key="code" :value="code">{{ code }}</option>
    </select>
    <span class="text-xs text-slate-500">You pay in the currency of your billing country, shown before payment.</span>
  </div>
</template>
<script setup>
import { onMounted, ref } from "vue";
import { getDisplayCurrency, setDisplayCurrency, requestDisplaySelection } from "../../data/displayCurrency";

const props = defineProps({ options: { type: Array, default: () => [] }, chosen: { type: String, default: "" } });
const emit = defineEmits(["change"]);
const saved = getDisplayCurrency();
const current = ref(props.options.includes(saved) ? saved : "");
if (saved && !props.options.includes(saved)) setDisplayCurrency("");
// Compare against the server-accepted selection, not component lifetime: a
// loading spinner may remount this selector after every response.
onMounted(() => {
  if (props.chosen !== current.value) {
    requestDisplaySelection(current.value);
    emit("change", current.value);
  }
});
function choose(code) {
  current.value = setDisplayCurrency(code);
  requestDisplaySelection(current.value);
  emit("change", current.value);
}
</script>
