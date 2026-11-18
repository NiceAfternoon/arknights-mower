<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  title: { type: String, required: true },
  open: Boolean
})
const expanded = ref(props.open)

watch(
  () => props.open,
  (open) => {
    if (open) expanded.value = true
  }
)
</script>

<template>
  <details
    class="rc-panel statistics-details"
    :open="expanded || undefined"
    @toggle="expanded = $event.currentTarget.open"
  >
    <summary>{{ title }}</summary>
    <div class="statistics-details__body"><slot :expanded="expanded" /></div>
  </details>
</template>

<style scoped>
.statistics-details summary {
  padding: 15px 20px;
  color: var(--rc-ink-2);
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
}

.statistics-details summary::marker {
  color: var(--rc-muted);
}

.statistics-details summary:hover {
  color: var(--rc-ink);
}

.statistics-details summary:focus-visible {
  border-radius: var(--rc-r-lg);
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.statistics-details__body {
  display: grid;
  gap: 14px;
  padding: 0 20px 20px;
}

.statistics-details__body :deep(.rc-panel) {
  border-radius: var(--rc-r);
}

@media (max-width: 720px) {
  .statistics-details summary {
    padding: 14px 16px;
  }

  .statistics-details__body {
    padding: 0 12px 12px;
  }
}
</style>
