import { describe, expect, it } from 'vitest'
import {
  POOL_TAG_GROUPS,
  RECRUIT_POOL,
  analyzeSlotPool,
  calculateRecruitCombinations
} from './calculator'

describe('PRTS 公招词条组合推演引擎', () => {
  it('构建完整的公开招募干员池与四类词条分组', () => {
    expect(RECRUIT_POOL.length).toBeGreaterThan(150)
    expect(POOL_TAG_GROUPS.map((group) => group.key)).toEqual([
      'qualification',
      'profession',
      'position',
      'ability'
    ])
  })

  it('无高级资深干员时排除全部六星，准确区分现版本单词条 4★+ 与双词条无资深 5★ 锁卡', () => {
    const combos = calculateRecruitCombinations(['召唤', '辅助干员', '生存', '重装干员'])
    // 豆苗入池后，单选召唤保底 4★（豆苗 + 梅尔）
    const singleSummon = combos.find((row) => row.key === '9h:召唤')
    expect(singleSummon.guaranteedStars).toBe(4)
    expect(singleSummon.candidates.every((op) => op.stars !== 6)).toBe(true)

    // 召唤＋辅助干员 09:00 唯一锁 5★ 梅尔
    const mayerLock = combos.find((row) => row.key === '9h:召唤+辅助干员')
    expect(mayerLock.guaranteedStars).toBe(5)
    expect(mayerLock.candidates.map((op) => op.name)).toEqual(['梅尔'])

    // 生存＋重装干员 09:00 唯一锁公招专属 5★ 火神
    const vulcanLock = combos.find((row) => row.key === '9h:生存+重装干员')
    expect(vulcanLock.guaranteedStars).toBe(5)
    expect(vulcanLock.candidates.map((op) => op.name)).toEqual(['火神'])
  })

  it('同时支持 09:00 五星锁卡与 03:50 隐藏支援机械狙击（爆发＋狙击锁守林人、爆发＋特种锁 THRM-EX、元素锁 PhonoR-0）', () => {
    const nuker = calculateRecruitCombinations(['爆发', '狙击干员', '特种干员'], {
      char_376_therex: { owned: false, potential: null }
    })
    const firewatchLock = nuker.find((row) => row.key === '9h:爆发+狙击干员')
    expect(firewatchLock.guaranteedStars).toBe(5)
    expect(firewatchLock.candidates.map((op) => op.name)).toEqual(['守林人'])

    const robotSnipe = nuker.find((row) => row.mode === '3h50' && row.tags.includes('特种干员'))
    expect(robotSnipe).toBeTruthy()
    expect(robotSnipe.durationLabel).toBe('03:50')
    expect(robotSnipe.candidates.map((op) => op.name)).toEqual(['THRM-EX'])
    expect(robotSnipe.candidates[0].unowned).toBe(true)

    const elemental = calculateRecruitCombinations(['元素'])
    expect(elemental[0].mode).toBe('3h50')
    expect(elemental[0].candidates[0].name).toBe('PhonoR-0')
  })

  it('高级资深干员组合标记 09:00 必出并合并森空岛持有与满潜信息', () => {
    const combos = calculateRecruitCombinations(['高级资深干员', '生存', '近战位'], {
      char_311_mudrok: { owned: false, potential: null },
      char_017_huang: { owned: true, potential: 6 }
    })
    expect(combos[0].guaranteedStars).toBe(6)
    expect(combos[0].sureLock).toBe(true)
    const mudrock = combos[0].candidates.find((op) => op.name === '泥岩')
    const blaze = combos[0].candidates.find((op) => op.name === '煌')
    expect(mudrock?.unowned).toBe(true)
    expect(blaze?.fullPotential).toBe(true)
  })

  it('为公招位推演已选词条候选与空闲槽位高星预警', () => {
    const recruitingSlot = analyzeSlotPool({
      state: 'recruiting',
      selected_tags: ['快速复活'],
      duration_minutes: 540
    })
    expect(recruitingSlot.kind).toBe('selected')
    expect(recruitingSlot.guaranteedStars).toBe(4)
    expect(recruitingSlot.candidates.map((op) => op.name)).toContain('砾')

    const availableSlot = analyzeSlotPool({
      state: 'available',
      tags: [{ tag: '高级资深干员' }, { tag: '输出' }, { tag: '近战位' }]
    })
    expect(availableSlot.kind).toBe('available_preview')
    expect(availableSlot.guaranteedStars).toBe(6)
    expect(availableSlot.badge).toBe('6★ 必出')
  })
})
