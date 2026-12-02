/**
 * PRTS 公开招募词条组合与卡池推演引擎：
 * 基于内置 recruit.json 与森空岛持有/潜能快照，离线计算 09:00 高星保底与 03:50 支援机械狙击方案。
 */
import recruitCatalog from '../../../arknights_mower/data/recruit.json'
import { avatarUrl } from './format'
import { TAG_CATEGORIES, tagCategory, isRareTag } from './tags'

const RAW_ENTRIES = Object.entries(recruitCatalog || {}).map(([charId, info]) => ({
  charId,
  name: typeof info?.name === 'string' ? info.name : charId,
  stars: Number.isInteger(info?.stars) ? info.stars : 3,
  tags: Array.isArray(info?.tags) ? info.tags.filter((t) => typeof t === 'string' && t) : []
}))

export const RECRUIT_POOL = Object.freeze(
  [...RAW_ENTRIES].sort(
    (left, right) => right.stars - left.stars || left.charId.localeCompare(right.charId)
  )
)

export const RECRUIT_BY_ID = new Map(RECRUIT_POOL.map((op) => [op.charId, op]))
export const RECRUIT_BY_NAME = new Map(RECRUIT_POOL.map((op) => [op.name, op]))

export const POOL_TAG_GROUPS = (() => {
  const tagSet = new Set()
  for (const op of RECRUIT_POOL) {
    for (const tag of op.tags) tagSet.add(tag)
  }
  const byCategory = new Map(TAG_CATEGORIES.map((cat) => [cat.key, []]))
  for (const tag of tagSet) {
    const key = tagCategory(tag)
    if (!byCategory.has(key)) byCategory.set(key, [])
    byCategory.get(key).push(tag)
  }
  return Object.freeze(
    TAG_CATEGORIES.map((cat) => ({
      ...cat,
      tags: Object.freeze(
        (byCategory.get(cat.key) || []).sort((a, b) => {
          const rareDiff = (isRareTag(b) ? 1 : 0) - (isRareTag(a) ? 1 : 0)
          return rareDiff || a.localeCompare(b, 'zh-CN')
        })
      )
    })).filter((cat) => cat.tags.length > 0)
  )
})()

export const PRTS_LOCK_PRESETS = Object.freeze([
  {
    id: 'top',
    label: '高级资深 6★',
    badge: '6★ 必出',
    tone: 6,
    tags: ['高级资深干员', '近战位', '生存'],
    summary: '拉满 09:00 高级资深绝不脱落，搭配职业/位置/能力可精确缩小六星范围'
  },
  {
    id: 'vulcan',
    label: '公招专属火神',
    badge: '5★ 锁火神',
    tone: 5,
    tags: ['生存', '防护', '重装干员'],
    summary: '无资深锁公招专属五星！生存＋重装或生存＋防护 09:00 唯一锁定 5★ 火神'
  },
  {
    id: 'crowd-control',
    label: '控场双路线',
    badge: '5★ / 1★',
    tone: 5,
    tags: ['控场', '先锋干员', '近战位', '辅助干员'],
    summary:
      '单选控场保底 4★+（含卡达/深靛）；搭近战/先锋/辅助 09:00 锁 5★，控场＋先锋 03:50 博 CONFESS-47'
  },
  {
    id: 'nuker',
    label: '爆发双路线',
    badge: '5★ / 1★',
    tone: 5,
    tags: ['爆发', '远程位', '狙击干员', '特种干员'],
    summary:
      '单选爆发保底 4★+（含刻刀）；搭远程/狙击/术师 09:00 锁 5★ 守林人/莱恩哈特，搭特种 03:50 唯一锁 THRM-EX'
  },
  {
    id: 'summon-debuff',
    label: '召唤/削弱锁五星',
    badge: '5★ 锁卡',
    tone: 5,
    tags: ['召唤', '削弱', '辅助干员', '快速复活'],
    summary:
      '豆苗入池后单选召唤为 4★+；召唤＋辅助锁 5★ 梅尔，削弱＋辅助锁初雪/巫恋，削弱＋快活锁槐琥'
  },
  {
    id: 'elemental',
    label: '元素唯一锁小车',
    badge: '1★ 唯一',
    tone: 1,
    tags: ['元素', '远程位', '辅助干员'],
    summary: '公招仅 PhonoR-0 含元素词条，务必设 03:50（设 09:00 必定脱落）'
  },
  {
    id: 'four-guarantees',
    label: '八大单选 4★+ 词条',
    badge: '4★+ 稳黄绿票',
    tone: 4,
    tags: ['快速复活', '特种干员', '位移', '支援'],
    summary:
      '快活、特种、位移、削弱、支援、控场、爆发、召唤 8 词条单选 09:00 均稳出 4★+（30 绿票＋满潜信物黄票）'
  },
  {
    id: 'robots',
    label: '支援机械车库',
    badge: '1★ 小车',
    tone: 1,
    tags: ['支援机械', '治疗', '支援', '防护'],
    summary: '支援机械务必选 03:50，搭配职业或位置缩小至特定支援机械'
  }
])

export const PRTS_MECHANICS = Object.freeze([
  {
    title: '09:00 资质词条保护法则',
    tag: '必出铁律',
    icon: '高级凭证',
    body: '招募时间拉满 09:00 时，「高级资深干员」与「资深干员」绝对不会被系统随机划掉；同时 07:40 起自动排除全部 1★ 与 2★ 干员。'
  },
  {
    title: '03:50 支援机械防脱落法则',
    tag: '小车专属',
    icon: 'THRM-EX的信物',
    body: '「支援机械」与「元素」等 1★ 专属路线最高只能设为 03:50。一旦超过 03:50，1★ 干员被系统剔除，对应词条 100% 强制划掉。'
  },
  {
    title: '版本公招池轮换强制刷新',
    tag: '囤高资必看',
    icon: '招聘许可',
    body: '官方扩充公招干员池维护时，所有「未开始招募」槽位的词条会被全局强制刷新；已点击开始进入倒计时的槽位不受影响。'
  },
  {
    title: '满潜四星与凭证转化效率',
    tag: '黄绿票精算',
    icon: '资质凭证',
    body: '首次获取任意干员固定 +1 黄票；重复 4★ 给 30 绿票（满潜信物再兑 1 黄票），重复 5★ 给 5/8 黄票（满潜再兑 5 黄票），重复 6★ 给 10/15 黄票（满潜再兑 10 黄票）。'
  }
])

function combinationsOf(items, maxLen = 3) {
  const result = []
  const limit = Math.min(maxLen, items.length)
  function walk(start, acc) {
    if (acc.length >= 1) result.push([...acc])
    if (acc.length === limit) return
    for (let index = start; index < items.length; index += 1) {
      acc.push(items[index])
      walk(index + 1, acc)
      acc.pop()
    }
  }
  walk(0, [])
  return result
}

export function annotateCandidate(op, poolRoster = {}, guaranteedStars = null) {
  const rosterEntry = poolRoster && typeof poolRoster === 'object' ? poolRoster[op.charId] : null
  const owned = typeof rosterEntry?.owned === 'boolean' ? rosterEntry.owned : null
  const potential =
    Number.isInteger(rosterEntry?.potential) &&
    rosterEntry.potential >= 1 &&
    rosterEntry.potential <= 6
      ? rosterEntry.potential
      : null
  return {
    charId: op.charId,
    name: op.name,
    stars: op.stars,
    tags: op.tags,
    avatar: avatarUrl(op.name),
    owned,
    potential,
    unowned: owned === false,
    fullPotential: potential === 6,
    upside: Number.isInteger(guaranteedStars) ? op.stars > guaranteedStars : false
  }
}

function matchingPool(tags) {
  const hasTop = tags.includes('高级资深干员')
  return RECRUIT_POOL.filter((op) => {
    if (!hasTop && op.stars === 6) return false
    return tags.every((tag) => op.tags.includes(tag))
  })
}

function tierPriority(stars) {
  if (stars === 6) return 60
  if (stars === 5) return 50
  if (stars === 4) return 40
  if (stars === 1) return 35
  if (stars === 3) return 20
  return 10
}

/**
 * 计算给定词条集合（最多 6 个）下的所有有效公招组合：
 * - 常规 09:00 组合（排除 1★/2★，计算最低保底星级与高星上限候选）
 * - 03:50 支援机械/特殊一星狙击组合（含支援机械，或无 2★/3★ 污染的一星组合如「元素」「爆发＋特种」）
 */
export function calculateRecruitCombinations(selectedTags, poolRoster = {}) {
  const uniqueTags = [
    ...new Set(
      (Array.isArray(selectedTags) ? selectedTags : []).filter(
        (tag) => typeof tag === 'string' && tag.trim()
      )
    )
  ].slice(0, 6)

  if (!uniqueTags.length) return []

  const subsets = combinationsOf(uniqueTags, 3)
  const rows = []

  for (const tags of subsets) {
    const matched = matchingPool(tags)
    if (!matched.length) continue

    const hasTop = tags.includes('高级资深干员')
    const hasSenior = tags.includes('资深干员')
    const hasRobotTag = tags.includes('支援机械')
    const hasStarterTag = tags.includes('新手')

    // 1. 09:00 模式（不含必定在 9h 脱落的支援机械/新手词条）
    if (!hasRobotTag && !hasStarterTag) {
      const eligible9h = hasTop
        ? matched.filter((op) => op.stars === 6)
        : matched.filter((op) => op.stars >= 3 && op.stars <= 5)

      if (eligible9h.length > 0) {
        const guaranteedStars = Math.min(...eligible9h.map((op) => op.stars))
        const maxStars = Math.max(...eligible9h.map((op) => op.stars))
        const sortedOps = [...eligible9h].sort(
          (a, b) =>
            (a.stars === guaranteedStars ? 0 : 1) - (b.stars === guaranteedStars ? 0 : 1) ||
            b.stars - a.stars ||
            a.charId.localeCompare(b.charId)
        )
        const candidates = sortedOps.map((op) => annotateCandidate(op, poolRoster, guaranteedStars))
        const minCandidates = candidates.filter((c) => c.stars === guaranteedStars)
        const sureLock = hasTop || hasSenior

        rows.push({
          key: `9h:${[...tags].sort().join('+')}`,
          mode: '9h',
          tags,
          durationMinutes: 540,
          durationLabel: '09:00',
          guaranteedStars,
          maxStars,
          sureLock,
          guaranteeLabel: sureLock
            ? `${guaranteedStars}★ 必出`
            : guaranteedStars >= 4
              ? `${guaranteedStars}★ 保底`
              : '3★+ 常驻',
          advice: sureLock
            ? '拉满 9 小时资质词条不划掉'
            : guaranteedStars >= 4
              ? minCandidates.length === 1
                ? `标签未划掉时唯一锁定 ${minCandidates[0].name}`
                : '拉满 9 小时排除低星，词条不划即保底'
              : '常规三星以上池（7:40 或 9:00）',
          candidates,
          minCandidateCount: minCandidates.length,
          unownedCount: candidates.filter((c) => c.unowned).length,
          minUnownedCount: minCandidates.filter((c) => c.unowned).length,
          priority: tierPriority(guaranteedStars)
        })
      }
    }

    // 2. 03:50 支援机械 / 隐藏一星狙击模式
    if (!hasTop && !hasSenior && !hasStarterTag) {
      const eligible350 = matched.filter((op) => op.stars >= 1 && op.stars <= 5)
      const robots = eligible350.filter((op) => op.stars === 1)
      const hasLowStarDilution = eligible350.some((op) => op.stars === 2 || op.stars === 3)

      if (robots.length > 0 && (hasRobotTag || !hasLowStarDilution)) {
        const sortedOps = [...eligible350].sort(
          (a, b) =>
            (a.stars === 1 ? 0 : 1) - (b.stars === 1 ? 0 : 1) ||
            b.stars - a.stars ||
            a.charId.localeCompare(b.charId)
        )
        const candidates = sortedOps.map((op) => annotateCandidate(op, poolRoster, 1))
        rows.push({
          key: `3h50:${[...tags].sort().join('+')}`,
          mode: '3h50',
          tags,
          durationMinutes: 230,
          durationLabel: '03:50',
          guaranteedStars: 1,
          maxStars: Math.max(...eligible350.map((op) => op.stars)),
          sureLock: false,
          guaranteeLabel: hasRobotTag
            ? robots.length === 1
              ? `1★ 锁 ${robots[0].name}`
              : '1★ 支援机械'
            : `1★ 狙击小车`,
          advice: hasRobotTag
            ? '务必设为 03:50，超时词条必被划掉'
            : eligible350.length === 1
              ? `隐藏锁卡！设为 03:50 唯一锁定 ${robots[0].name}`
              : '设为 03:50 可在无三星干扰下博取支援机械',
          candidates,
          minCandidateCount: robots.length,
          unownedCount: candidates.filter((c) => c.unowned).length,
          minUnownedCount: candidates.filter((c) => c.stars === 1 && c.unowned).length,
          priority: tierPriority(1) + (eligible350.length === robots.length ? 2 : 0)
        })
      }
    }

    // 3. 2★ 新手词条专属展示
    if (hasStarterTag && !hasTop && !hasSenior && !hasRobotTag) {
      const starters = matched.filter((op) => op.stars === 2)
      if (starters.length > 0) {
        const candidates = starters.map((op) => annotateCandidate(op, poolRoster, 2))
        rows.push({
          key: `2star:${[...tags].sort().join('+')}`,
          mode: '1h',
          tags,
          durationMinutes: 60,
          durationLabel: '01:00',
          guaranteedStars: 2,
          maxStars: 2,
          sureLock: false,
          guaranteeLabel: '2★ 新手池',
          advice: '01:00 可招募二星干员（07:40 以上新手必脱落）',
          candidates,
          minCandidateCount: candidates.length,
          unownedCount: candidates.filter((c) => c.unowned).length,
          minUnownedCount: candidates.filter((c) => c.unowned).length,
          priority: tierPriority(2)
        })
      }
    }
  }

  return rows.sort(
    (left, right) =>
      right.priority - left.priority ||
      left.minCandidateCount - right.minCandidateCount ||
      left.tags.length - right.tags.length ||
      left.key.localeCompare(right.key, 'zh-CN')
  )
}

/**
 * 为公招位卡片推演当前选中词条或已观察 5 词条的保底与候选干员预览。
 */
export function analyzeSlotPool(slotRow, poolRoster = {}) {
  const rawTags = Array.isArray(slotRow?.tags)
    ? slotRow.tags
        .map((item) => (typeof item === 'string' ? item : item?.tag))
        .filter((tag) => typeof tag === 'string' && tag)
    : []
  const selected = Array.isArray(slotRow?.selected_tags)
    ? slotRow.selected_tags.filter((tag) => typeof tag === 'string' && tag)
    : null
  const duration = Number.isInteger(slotRow?.duration_minutes) ? slotRow.duration_minutes : null

  // 情况 1：已确认开招且选择了具体词条
  if (selected && selected.length > 0) {
    const combos = calculateRecruitCombinations(selected, poolRoster)
    const preferredMode = duration !== null && duration <= 230 ? '3h50' : '9h'
    const exactKey = [...selected].sort().join('+')
    const exact =
      combos.find((c) => c.mode === preferredMode && [...c.tags].sort().join('+') === exactKey) ||
      combos.find((c) => [...c.tags].sort().join('+') === exactKey) ||
      combos.find((c) => c.mode === preferredMode) ||
      combos[0]
    if (exact) {
      const focusCandidates = exact.candidates.filter((c) => c.stars === exact.guaranteedStars)
      return {
        kind: 'selected',
        guaranteedStars: exact.guaranteedStars,
        badge: exact.guaranteeLabel,
        note: exact.advice,
        comboTags: exact.tags,
        candidates: (focusCandidates.length ? focusCandidates : exact.candidates).slice(0, 6),
        extraCount: Math.max(
          0,
          (focusCandidates.length ? focusCandidates.length : exact.candidates.length) - 6
        ),
        hasUnowned: exact.minUnownedCount > 0
      }
    }
  }

  // 情况 2：已确认开招且明确未选任何标签（无词条 9h 常驻）
  if (Array.isArray(slotRow?.selected_tags) && slotRow.selected_tags.length === 0) {
    return {
      kind: 'unselected',
      guaranteedStars: duration === null || duration >= 460 ? 3 : 1,
      badge: duration === null || duration >= 460 ? '无词条 · 3★+' : '短时常驻',
      note: '未勾选词条直接招募，保底获得三星及以上常驻干员',
      comboTags: [],
      candidates: [],
      extraCount: 0,
      hasUnowned: false
    }
  }

  // 情况 3：空闲槽位已观察到词条组，推演最佳可用方案
  if (rawTags.length > 0) {
    const combos = calculateRecruitCombinations(rawTags, poolRoster)
    const best = combos[0]
    if (best) {
      const focusCandidates = best.candidates.filter((c) => c.stars === best.guaranteedStars)
      return {
        kind: 'available_preview',
        guaranteedStars: best.guaranteedStars,
        badge:
          best.guaranteedStars >= 4 || best.guaranteedStars === 1
            ? best.guaranteeLabel
            : '最高 3★+',
        note:
          best.guaranteedStars >= 4 || best.guaranteedStars === 1
            ? `最佳方案：${best.tags.join('＋')}（${best.durationLabel}）`
            : '当前词条组无四星以上或小车锁卡',
        comboTags: best.tags,
        candidates:
          best.guaranteedStars >= 4 || best.guaranteedStars === 1
            ? focusCandidates.slice(0, 5)
            : [],
        extraCount:
          best.guaranteedStars >= 4 || best.guaranteedStars === 1
            ? Math.max(0, focusCandidates.length - 5)
            : 0,
        hasUnowned: best.minUnownedCount > 0
      }
    }
  }

  return null
}
