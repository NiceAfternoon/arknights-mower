<script setup>
/**
 * 公招账号卡：展示当前绑定账号，提供绑定/取消入口。
 * 写操作通过 emit 交给页面执行，组件只维护下拉选择。
 */
import { computed, ref, watch } from 'vue'
import PersonOutline from '@vicons/ionicons5/es/PersonOutline'
import { shortTime } from './format'

const props = defineProps({
  account: { type: Object, default: () => ({ binding: null, accounts: [] }) },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const emit = defineEmits(['bind-account', 'clear-account'])

const selectedKey = ref('')
const binding = computed(() => props.account?.binding || null)
const accounts = computed(() =>
  Array.isArray(props.account?.accounts) ? props.account.accounts : []
)
const boundAt = computed(() => shortTime(binding.value?.bound_at))
const latestAt = computed(() => shortTime(binding.value?.latest_observed_at))
const snapshotCount = computed(() => {
  const value = binding.value?.snapshot_count
  return Number.isFinite(value) ? value : null
})

watch(
  () => [props.account?.binding, props.account?.accounts],
  ([current, rows]) => {
    if (current || !Array.isArray(rows) || rows.length !== 1) return
    selectedKey.value = rows[0].account_key
  },
  { immediate: true }
)

function bind() {
  if (!selectedKey.value || props.loading) return
  emit('bind-account', selectedKey.value)
}

function clear() {
  if (props.loading) return
  emit('clear-account')
}
</script>

<template>
  <section class="rc-panel account-card" aria-labelledby="recruit-account-title">
    <header class="account-card__head">
      <h2 id="recruit-account-title" class="account-card__title">
        <PersonOutline class="account-card__icon" aria-hidden="true" />
        账号
      </h2>
      <span v-if="loading" class="rc-pill rc-pill--muted rc-pill--plain">读取中</span>
      <span v-else-if="binding" class="rc-pill rc-pill--live">已绑定</span>
      <span v-else class="rc-pill rc-pill--plain">未绑定</span>
    </header>

    <p v-if="error" class="rc-error-strip account-card__error" role="alert">{{ error }}</p>

    <template v-if="binding">
      <p class="account-card__label">{{ binding.label }}</p>
      <p class="account-card__meta rc-mono">
        <span v-if="snapshotCount !== null">{{ snapshotCount }} 份快照</span>
        <span v-if="latestAt">最近 {{ latestAt }}</span>
        <span v-else-if="boundAt">绑定于 {{ boundAt }}</span>
      </p>
      <p class="account-card__hint rc-muted">绑定后，新公招记录会归入此账号。</p>
      <div class="account-card__actions">
        <button
          type="button"
          class="rc-btn rc-btn--sm rc-btn--ghost"
          :disabled="loading"
          @click="clear"
        >
          取消绑定
        </button>
      </div>
    </template>

    <template v-else>
      <p class="account-card__hint rc-muted">若没有可选账号，先在养成规划刷新森空岛数据。</p>
      <div class="account-card__actions">
        <label class="account-card__select">
          <span class="rc-mono">森空岛账号</span>
          <select
            v-model="selectedKey"
            class="rc-select"
            :disabled="!accounts.length || loading"
            aria-label="选择公招账号"
          >
            <option value="">{{ accounts.length ? '选择账号' : '暂无可绑定账号' }}</option>
            <option v-for="item in accounts" :key="item.account_key" :value="item.account_key">
              {{ item.label }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="rc-btn rc-btn--sm rc-btn--primary"
          :disabled="!selectedKey || loading"
          @click="bind"
        >
          绑定账号
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.account-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px 20px;
}

.account-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.account-card__title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--rc-ink);
}

.account-card__icon {
  width: 16px;
  height: 16px;
  color: var(--rc-muted);
}

.account-card__error {
  font-size: 12px;
}

.account-card__label {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--rc-ink-2);
  overflow-wrap: anywhere;
}

.account-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--rc-faint);
}

.account-card__hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}

.account-card__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.account-card__select {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.account-card__select .rc-mono {
  color: var(--rc-faint);
  white-space: nowrap;
}

.account-card__select .rc-select {
  max-width: 220px;
}

@media (max-width: 720px) {
  .account-card__actions {
    align-items: stretch;
    flex-direction: column;
  }
  .account-card__select {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
  .account-card__select .rc-select {
    max-width: none;
    width: 100%;
  }
}
</style>
