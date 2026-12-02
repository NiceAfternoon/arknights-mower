import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitCalculator from './RecruitCalculator.vue'

async function renderCalc(props = {}, act) {
  let instance
  const app = createSSRApp(
    {
      ...RecruitCalculator,
      setup(innerProps, context) {
        instance = RecruitCalculator.setup(innerProps, context)
        if (act) act(instance)
        return instance
      }
    },
    props
  )
  const html = await renderToString(app)
  return { html, instance }
}

describe('PRTS 公招词条计算器视图', () => {
  it('支持载入初始词条、展示实机槽位快捷导入、融合森空岛未持有与满潜标记并呈现机制速查', async () => {
    const { html, instance } = await renderCalc({
      initialTags: ['生存', '重装干员', '输出'],
      slots: [
        {
          slot: 1,
          state: 'available',
          tags: [{ tag: '高级资深干员' }, { tag: '治疗' }, { tag: '重装干员' }]
        }
      ],
      poolRoster: {
        char_163_hpsts: { owned: false, potential: null },
        char_209_ardign: { owned: true, potential: 6 }
      }
    })

    expect(instance.selectedTags.value).toEqual(['生存', '重装干员', '输出'])
    expect(html).toContain('PRTS 公招词条计算器')
    expect(html).toContain('载入公招位标签')
    expect(html).toContain('1 号位')
    expect(html).toContain('高级资深干员、治疗、重装干员')
    expect(html).toContain('已关联森空岛持有与潜能')
    expect(html).toContain('火神')
    expect(html).toContain('未持有')
    expect(html).toContain('5★ 保底')
    expect(html).toMatch(/<details\b[^>]*><summary[^>]*>公开招募机制速查<\/summary>/)
    expect(html).toContain('09:00 资质词条保护法则')
    expect(html).toContain('03:50 支援机械防脱落法则')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('支持切换最多 6 个词条、仅看 4★+ 与小车筛选以及清空空态', async () => {
    const { html: lockHtml, instance } = await renderCalc(
      { initialTags: ['近战位', '爆发', '特种干员'] },
      (calc) => {
        calc.filterMode.value = 'lock'
      }
    )
    // 爆发+特种干员锁定 1★ THRM-EX（03:50），单选爆发或特种干员为 4★ 保底（09:00），常规近战位 3★ 被过滤
    expect(lockHtml).toContain('THRM-EX')
    expect(lockHtml).toContain('03:50')
    expect(
      instance.filteredCombinations.value.every(
        (c) => c.guaranteedStars >= 4 || c.guaranteedStars === 1
      )
    ).toBe(true)

    const { html: emptyHtml } = await renderCalc({}, (calc) => {
      calc.clearTags()
    })
    expect(emptyHtml).toContain('请在上方点选 1 至 6 个公招词条')
  })
})
