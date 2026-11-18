<script setup>
import { NIcon } from 'naive-ui'
import '@/theme/workspace.css'

defineProps({
  modelValue: { type: String, required: true },
  views: { type: Array, required: true },
  label: { type: String, required: true },
  sticky: Boolean
})
const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <nav class="workspace-view-nav" :class="{ 'is-sticky': sticky }" :aria-label="label">
    <div class="workspace-view-nav__tabs" role="tablist" :aria-label="label">
      <button
        v-for="view in views"
        :key="view.key"
        type="button"
        role="tab"
        class="workspace-view-nav__tab"
        :class="{ 'is-active': modelValue === view.key }"
        :aria-selected="modelValue === view.key"
        @click="emit('update:modelValue', view.key)"
      >
        <n-icon v-if="view.icon" :component="view.icon" :size="15" aria-hidden="true" />
        <span>{{ view.label }}</span>
        <span
          v-if="view.placeholder || view.meta"
          class="workspace-view-nav__meta"
          :class="{ 'is-important': view.important }"
        >
          <span
            v-if="view.placeholder"
            class="skeleton-bone skeleton-text"
            :style="{ '--skeleton-w': view.placeholder }"
          />
          <template v-else>{{ view.meta }}</template>
        </span>
      </button>
    </div>
    <div v-if="$slots.tools" class="workspace-view-nav__tools">
      <slot name="tools" />
    </div>
  </nav>
</template>

<style scoped>
.workspace-view-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 6px 2px;
}

.workspace-view-nav.is-sticky {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--gp-page);
}

.workspace-view-nav__tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  max-width: 100%;
  background: var(--gp-surface-2);
}

.workspace-view-nav__tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--gp-muted);
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 180ms var(--gp-ease),
    color 180ms var(--gp-ease);
}

.workspace-view-nav__tab:hover {
  color: var(--gp-ink);
  background: var(--gp-surface-3);
}

.workspace-view-nav__tab:focus-visible {
  outline: 2px solid var(--gp-accent);
  outline-offset: 2px;
}

.workspace-view-nav__tab.is-active {
  background: var(--gp-ink);
  color: var(--gp-page);
}

.workspace-view-nav__meta {
  font-family: var(--gp-mono);
  font-variant-numeric: tabular-nums;
  padding: 0 5px;
  border-radius: calc(4px * var(--mower-corner-scale, 1));
  corner-shape: var(--mower-corner-shape);
  background: var(--gp-surface);
  color: var(--gp-ink-2);
  font-size: 10.5px;
  font-weight: 700;
  line-height: 17px;
}

.workspace-view-nav__tab.is-active .workspace-view-nav__meta {
  background: color-mix(in srgb, var(--gp-page) 16%, transparent);
  color: var(--gp-page);
}

.workspace-view-nav__tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

@media (max-width: 720px) {
  .workspace-view-nav {
    gap: 8px;
    padding: 4px 0;
  }
  .workspace-view-nav__tabs {
    width: 100%;
    overflow-x: auto;
    justify-content: space-between;
    scrollbar-width: none;
  }
  .workspace-view-nav__tabs::-webkit-scrollbar {
    display: none;
  }
  .workspace-view-nav__tab {
    flex: 1 0 auto;
    justify-content: center;
    padding: 0 10px;
    height: 32px;
    font-size: 12.5px;
  }
  .workspace-view-nav__meta:not(.is-important) {
    display: none;
  }
  .workspace-view-nav__tools {
    width: 100%;
    justify-content: flex-end;
  }
}
@media (prefers-reduced-motion: reduce) {
  .workspace-view-nav__tab {
    transition: none;
  }
}
</style>
