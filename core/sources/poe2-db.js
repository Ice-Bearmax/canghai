// 数据源：PoE2 技能宝石（poe2db.tw 官方 wiki，简中）
//
// 从 https://poe2db.tw/cn/Skill_Gems 抓取技能宝石列表，解析出
// 「宝石名（中文）+ 英文 slug + 等级 + 关键词标签」，映射成藏海 entry。
// 这些是 PoE2 专属技能，真实数据来自官方 wiki，非编造。
//
// ⚠️ 依赖 poe2db.tw 的 HTML 结构（<a class="gem_*">名</a> (级) + gem_tags div）。
//    站点改版会导致解析失效 —— 失败时由 sync 的「保留旧库」语义兜底，并如实报错。
//    本源只覆盖技能宝石；通货/暗金等其它页面可改 config.page 扩展（解析规则需单独适配）。

import { ERR, sourceError } from '../errors.js';

const BASE = 'https://poe2db.tw';
const PAGE = '/cn/Skill_Gems';

function stripTags(s) {
  return s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export default {
  id: 'poe2db',
  label: 'PoE2 技能宝石（poe2db）',
  targetFile: 'poe2-gems.json',
  configSpec: {
    page: { type: 'string', default: '/cn/Skill_Gems', label: 'poe2db 页面路径' },
    limit: { type: 'number', default: 0, label: '最多条数(0=全部)' }
  },

  async fetch(ctx) {
    const page = ctx.config.page || PAGE;
    const url = BASE + page;
    let html;
    try {
      html = await ctx.fetch(url, { timeoutMs: 30000 });
    } catch (e) {
      throw sourceError(ERR.NETWORK, `拉取失败 ${url}: ${e.message}`, { sourceId: this.id });
    }
    if (typeof html !== 'string' || !html.includes('gem_')) {
      throw sourceError(ERR.PARSE, '页面未含宝石标记（疑似改版或被拦）', { sourceId: this.id });
    }
    // 按宝石锚点切段，逐段解析名字/等级/标签，比单个大正则更稳。
    const segs = html.split(/<a class="gem_\w+"/);
    const out = [];
    for (const seg of segs.slice(1)) {
      const head = seg.match(/^[^>]*href="(\/cn\/[^"]+)"[^>]*>([^<]+)<\/a>\s*\((\d+)\)/);
      if (!head) continue;
      const [, link, name, level] = head;
      const tagm = seg.slice(0, 1500).match(/<div class="gem_tags[^"]*">([\s\S]*?)<\/div>/);
      const tags = tagm
        ? [...tagm[1].matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g)].map((x) => stripTags(x[1])).filter(Boolean)
        : [];
      if (!name) continue;
      out.push({ name: stripTags(name), level: Number(level), slug: link.replace('/cn/', ''), tags });
    }
    const cap = Number(ctx.config.limit) || 0;
    const list = cap > 0 ? out.slice(0, cap) : out;
    if (!list.length) throw sourceError(ERR.EMPTY, 'PoE2 技能宝石：一条都没解析到（疑似改版）', { sourceId: this.id });
    return list;
  },

  normalize(raw) {
    return (raw || []).map((g) => {
      const tagsLine = g.tags.length ? g.tags.join('、') : '未知';
      const en = g.slug.replace(/_/g, ' ');
      return {
        title: g.name,
        aliases: [en, `Lv${g.level}`].filter(Boolean),
        meaning: `PoE2 技能宝石，等级要求 Lv${g.level}，关键词标签：${tagsLine}。是流放之路2 里靠技能宝石释放的主动技能之一。`,
        usage: `例：聊 PoE2 技能，${g.name}（Lv${g.level}，${tagsLine}）。`,
        tone: '机制',
        era: '流放之路2',
        freshness: '常用',
        tags: ['游戏', '流放之路2', '技能宝石']
      };
    }).filter((e) => e.title);
  }
};
