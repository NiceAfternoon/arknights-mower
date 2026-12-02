import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it } from 'vitest'
import RecruitBaseStaffing from './RecruitBaseStaffing.vue'

const clean = (html) => html.replace(/ data-v-\w+/g, '')

const render = async (props = {}) =>
  clean(await renderToString(createSSRApp({ render: () => h(RecruitBaseStaffing, props) })))

function sampleBase() {
  return {
    generated_at: 1793102400,
    source: 'live',
    observed_at: 1793102340,
    progression_available: true,
    office_level: 3,
    dorm_levels: [5, 5, 5, 5],
    office_plan: { primaries: ['艾雅法拉'], replacements: ['梓兰'] },
    rooms: [
      {
        room: 'contact',
        room_type: 'office',
        label: '人力办公室',
        level: 3,
        operators: [{ name: '梓兰', mood: 20.8, phase: 1, level: 55 }]
      },
      {
        room: 'central',
        room_type: 'control',
        label: '控制中枢',
        level: 5,
        operators: [
          { name: '八幡海铃', mood: 21.4, phase: 2, level: 60 },
          { name: '玛恩纳', mood: 22.1, phase: 2, level: 90 },
          { name: '阿米娅', mood: 23.0, phase: 2, level: 80 }
        ]
      },
      {
        room: 'dormitory_1',
        room_type: 'dormitory',
        label: '1 号宿舍',
        level: 5,
        operators: [{ name: '艾雅法拉', mood: 15.2, phase: 2, level: 90 }]
      }
    ],
    expedited_permit: {
      name: '加急许可',
      item_id: '7002',
      count: 28,
      observed_at: 1793102000,
      source: 'warehouse'
    }
  }
}

afterEach(() => {
  delete globalThis.window
})

describe('基建公招进驻与跨设施联动中枢', () => {
  it('展示人力办公室驻员、联络总效率构成、恢复周期、心情续航、跨设施联动与宿舍轮换干员', async () => {
    const html = await render({
      base: sampleBase(),
      office: {
        latest: {
          available: 2,
          capacity: 3,
          progress_percent: 64,
          source: 'office',
          observed_at: 1793102340
        }
      }
    })
    expect(html).toContain('基建公招进驻')
    expect(html).toContain('实时在岗')
    expect(html).toContain('Lv.3 办公室')
    expect(html).toContain('155%')
    expect(html).toContain('+55%')
    expect(html).toContain('单次恢复周期')
    expect(html).toContain('7小时45分')
    expect(html).toContain('办公技能')
    expect(html).toContain('中枢加成')
    expect(html).toContain('2 / 3')
    expect(html).toContain('充能 64%')

    // 办公室主力干员与基建技能图标
    expect(html).toContain('梓兰')
    expect(html).toContain('精一 Lv.55')
    expect(html).toContain('心情 20.8 / 24')
    expect(html).toContain('在岗常驻 +5%')
    expect(html).toContain('心理学')
    expect(html).toContain('/avatar/')
    expect(html).toContain('/building_skill/')

    // 跨设施公招联动与控制中枢协理条
    expect(html).toContain('八幡海铃')
    expect(html).toContain('联络速度 +10%')
    expect(html).toContain('玛恩纳')
    expect(html).toContain('公事公办')
    expect(html).toContain('控制中枢 3 人清醒协理')

    // 宿舍休整轮换干员
    expect(html).toContain('宿舍休整轮换')
    expect(html).toContain('艾雅法拉')
    expect(html).toContain('办公主力休整')
    expect(html).toContain('1 号宿舍 · 心情 15.2 / 24 恢复中')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('公招刷新次数已满时提示暂停恢复与办公室心情消耗', async () => {
    const now = Math.floor(Date.now() / 1000)
    const html = await render({
      base: sampleBase(),
      office: {
        latest: {
          available: 3,
          capacity: 3,
          observed_at: now - 30
        }
      }
    })
    expect(html).toContain('3 / 3')
    expect(html).toContain('已达上限')
    expect(html).toContain('次数已满 · 暂停恢复与办公室心情消耗')
    expect(html).toContain('刷新已满 · 暂停耗心情')
  })

  it('无基建记录时给出清晰空状态并保留排班编辑器跳转查询参数', async () => {
    globalThis.window = {
      location: new URL('http://localhost/record/recruitment?token=test-token&instance_name=main')
    }
    const html = await render()
    expect(html).toContain('尚未读取到基建进驻记录')
    expect(html).toContain('未进驻')
    expect(html).toContain('href="/plan?token=test-token&amp;instance_name=main"')
    expect(html).not.toMatch(/undefined|NaN/)
  })
})
