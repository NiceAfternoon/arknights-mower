<script setup>
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import WorkspaceViewNav from '@/components/WorkspaceViewNav.vue'
import GridOutline from '@vicons/ionicons5/es/GridOutline'
import PeopleOutline from '@vicons/ionicons5/es/PeopleOutline'
import CubeOutline from '@vicons/ionicons5/es/CubeOutline'
import BarChartOutline from '@vicons/ionicons5/es/BarChartOutline'
import RouteOutline from '@vicons/ionicons5/es/GitNetworkOutline'
import HammerOutline from '@vicons/ionicons5/es/HammerOutline'

const props = defineProps({
  modelValue: { type: String, default: 'overview' },
  operatorCount: { type: Number, default: 0 },
  missingKinds: { type: Number, default: 0 },
  readyCount: { type: Number, default: 0 },
  goalCount: { type: Number, default: 0 },
  // 首次读取时干员数和材料状态先画成占位块，读完后数字落在原处。
  placeholder: Boolean
})
const emit = defineEmits(['update:modelValue', 'open-route', 'open-workshop'])

const views = computed(() => [
  { key: 'overview', label: '总览', icon: GridOutline, meta: '' },
  {
    key: 'operators',
    label: '干员',
    icon: PeopleOutline,
    meta: props.operatorCount ? String(props.operatorCount) : '',
    placeholder: props.placeholder && '1.4em'
  },
  {
    key: 'materials',
    label: '材料',
    icon: CubeOutline,
    meta: props.missingKinds
      ? '缺 ' + props.missingKinds
      : props.readyCount
        ? '备齐 ' + props.readyCount
        : '',
    placeholder: props.placeholder && '2.6em'
  },
  { key: 'insights', label: '统计', icon: BarChartOutline, meta: '' }
])
</script>

<template>
  <WorkspaceViewNav
    :model-value="modelValue"
    :views="views"
    label="养成规划视图"
    sticky
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #tools>
      <button type="button" class="growth-viewnav__tool" @click="emit('open-route')">
        <n-icon :component="RouteOutline" :size="15" aria-hidden="true" />
        专精路线
      </button>
      <button type="button" class="growth-viewnav__tool" @click="emit('open-workshop')">
        <n-icon :component="HammerOutline" :size="15" aria-hidden="true" />
        加工站
      </button>
    </template>
  </WorkspaceViewNav>
</template>

<style scoped>
.growth-viewnav__tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--gp-hair-soft);
  border-radius: 999px;
  background: transparent;
  color: var(--gp-muted);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 160ms var(--gp-ease),
    border-color 160ms var(--gp-ease),
    background 160ms var(--gp-ease);
}

.growth-viewnav__tool:hover {
  color: var(--gp-ink);
  border-color: var(--gp-hair);
  background: var(--gp-surface);
}

.growth-viewnav__tool:focus-visible {
  outline: 2px solid var(--gp-accent);
  outline-offset: 2px;
}
</style>
