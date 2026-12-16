// 三国杀 DIY 文本技能解析、用语规范体检与安全自动修正工具

export interface ParsedSgsSkill {
  index: number;
  name: string;
  body: string;
}

export interface SgsLintIssue {
  id: string;
  code: string;
  severity: 'warn' | 'info';
  message: string;
  suggestion?: string;
  fixable: boolean;
}

// 排除常见武将卡元信息前缀，避免把“武将名 / 体力 / 设计思路 / FAQ”误识别为技能名
const META_PREFIX_STOP = new Set([
  '武将', '武将名', '名称', '称号', '势力', '体力', '体力值', '血量', '性别',
  '作者', '设计师', '出处', '备注', '说明', '注释', '标签', '话题',
  '设计思路', '思路', '设计理念', '背景', '定位', 'faq', 'FAQ', '例', '举例', '示例',
  'Des', 'des', 'DES',
]);

/**
 * 从 DIY 文本中解析技能列表，兼容：
 * 1. 【技能名】技能描述
 * 2. 技能名——技能描述 / 技能名》技能描述
 * 3. 行首 技能名：技能描述 / 技能名: 技能描述
 */
export function parseSgsSkills(text: string): ParsedSgsSkill[] {
  const source = (text || '').trim();
  if (!source) return [];

  const skills: ParsedSgsSkill[] = [];
  const seenNames = new Set<string>();
  const pushSkill = (rawName: string, rawBody: string) => {
    const name = rawName.trim().replace(/^技能[一二三四五六七八九十\d]*[：:]/, '').trim();
    const body = rawBody.trim();
    if (!name || name.length > 10 || META_PREFIX_STOP.has(name) || seenNames.has(name)) return;
    if (/^[0-9/\\∞]+$/.test(name)) return;
    seenNames.add(name);
    skills.push({ index: skills.length, name, body });
  };

  // 先按行识别明确带分隔符的技能定义，同时支持后续行拼接描述
  const lines = source.split(/\r?\n/);
  let current: { name: string; lines: string[] } | null = null;

  const flushCurrent = () => {
    if (current) {
      pushSkill(current.name, current.lines.join('\n'));
      current = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 形如 "【技能名】描述"（要求位于行首或标点后且后续非纯标点）
    const bracketMatch = line.match(/^(?:技能[一二三四五六七八九十\d]*[：:]\s*)?【([^\s【】]{1,10})】\s*(.*)$/);
    if (bracketMatch) {
      const candidate = bracketMatch[1].trim();
      const rest = bracketMatch[2].trim();
      // 过滤常见牌名【杀】【闪】等出现在句首的情况（若后面紧接“：”“，”或为技能开头词则视为技能）
      const commonCards = new Set(['杀', '闪', '桃', '酒', '决斗', '过河拆桥', '顺手牵羊', '无中生有', '无懈可击', '南蛮入侵', '万箭齐发', '桃园结义', '五谷丰登', '火攻', '铁索连环', '乐不思蜀', '兵粮寸断', '闪电']);
      if (!commonCards.has(candidate) && (rest.length >= 4 || /^锁定技|^限定技|^觉醒技|^转换技|^主公技|^隐匿技/.test(rest))) {
        flushCurrent();
        current = { name: candidate, lines: rest ? [rest] : [] };
        continue;
      }
    }

    // 形如 "技能名——描述" 或 "技能名》描述"
    const arrowMatch = line.match(/^([^\s：:【】—》]{2,8})(?:——+|》)\s*(.*)$/);
    if (arrowMatch && !META_PREFIX_STOP.has(arrowMatch[1])) {
      flushCurrent();
      current = { name: arrowMatch[1].trim(), lines: arrowMatch[2].trim() ? [arrowMatch[2].trim()] : [] };
      continue;
    }

    // 形如 "技能名：锁定技，..."（2~6 个汉字）
    const colonMatch = line.match(/^([\u4e00-\u9fa5]{2,6})[：:]\s*(.+)$/);
    if (colonMatch && !META_PREFIX_STOP.has(colonMatch[1]) && colonMatch[2].length >= 6) {
      flushCurrent();
      current = { name: colonMatch[1].trim(), lines: [colonMatch[2].trim()] };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }
  flushCurrent();

  return skills;
}

interface SafeReplaceRule {
  code: string;
  pattern: RegExp;
  replace: string;
  message: string;
  suggestion: string;
}

const SAFE_RULES: SafeReplaceRule[] = [
  {
    code: 'RECOVER_HP',
    pattern: /恢复(?=(?:\s*[0-9一二三四五六七八九十Xx]+点)?体力)/g,
    replace: '回复',
    message: '体力回复通常表述为“回复体力”而非“恢复体力”。',
    suggestion: '改为“回复…体力”',
  },
  {
    code: 'MAX_HP_WORDING',
    pattern: /体力值上限/g,
    replace: '体力上限',
    message: '标准用语为“体力上限”而非“体力值上限”。',
    suggestion: '改为“体力上限”',
  },
  {
    code: 'TYPO_SHOU_SHANG',
    pattern: /收到(?=(?:[0-9一二三四五六七八九十Xx]+点)?(?:[\u4e00-\u9fa5]{0,2})伤害)/g,
    replace: '受到',
    message: '疑似错别字：“收到伤害”应为“受到伤害”。',
    suggestion: '改为“受到…伤害”',
  },
  {
    code: 'DISCARD_WORDING',
    pattern: /(?:弃掉|丢弃)/g,
    replace: '弃置',
    message: '牌张弃牌标准用语为“弃置”。',
    suggestion: '改为“弃置”',
  },
  {
    code: 'LOSE_HP_WORDING',
    pattern: /(?:扣血|掉血)/g,
    replace: '失去体力',
    message: '非伤害扣减体力建议使用“失去体力”。',
    suggestion: '改为“失去体力”',
  },
  {
    code: 'DRAW_WORDING',
    pattern: /(?:摸取|抽取)(?=(?:牌|[0-9一二三四五六七八九十Xx]+张))/g,
    replace: '摸',
    message: '从牌堆摸牌通常简写为“摸X张牌”。',
    suggestion: '改为“摸”',
  },
  {
    code: 'PILE_IN_WORDING',
    pattern: /牌堆里/g,
    replace: '牌堆中',
    message: '区域表述建议写作“牌堆中”。',
    suggestion: '改为“牌堆中”',
  },
  {
    code: 'HALF_WIDTH_CARD_BRACKET',
    pattern: /\[(杀|闪|桃|酒|决斗|顺手牵羊|过河拆桥|无中生有|无懈可击|南蛮入侵|万箭齐发|桃园结义|五谷丰登|火攻|铁索连环|乐不思蜀|兵粮寸断|闪电)\]/g,
    replace: '【$1】',
    message: '卡牌名建议使用全角【】括号标注（如【杀】）。',
    suggestion: '将半角 [牌名] 替换为【牌名】',
  },
];

/**
 * 执行用语规范体检，返回可修正与提醒类问题列表
 */
export function lintSgsText(text: string): SgsLintIssue[] {
  const source = (text || '').trim();
  if (!source) return [];

  const issues: SgsLintIssue[] = [];
  for (const rule of SAFE_RULES) {
    if (rule.pattern.test(source)) {
      rule.pattern.lastIndex = 0;
      issues.push({
        id: rule.code,
        code: rule.code,
        severity: 'warn',
        message: rule.message,
        suggestion: rule.suggestion,
        fixable: true,
      });
    }
    rule.pattern.lastIndex = 0;
  }

  // 检查全角【】是否配对
  const leftBracket = (source.match(/【/g) || []).length;
  const rightBracket = (source.match(/】/g) || []).length;
  if (leftBracket !== rightBracket) {
    issues.push({
      id: 'UNBALANCED_BRACKET',
      code: 'UNBALANCED_BRACKET',
      severity: 'warn',
      message: `全角括号【】数量不配对（左 ${leftBracket} / 右 ${rightBracket}）。`,
      suggestion: '核对技能名或牌名括号是否漏写',
      fixable: false,
    });
  }

  // 常见歧义与时机提醒
  if (/出牌阶段/.test(source) && /每回合限一次/.test(source) && !/出牌阶段限一次/.test(source)) {
    issues.push({
      id: 'PHASE_LIMIT_HINT',
      code: 'PHASE_LIMIT_HINT',
      severity: 'info',
      message: '同时出现“出牌阶段”与“每回合限一次”，如仅能在单个出牌阶段发动建议写作“出牌阶段限一次”。',
      fixable: false,
    });
  }

  if (/造成(?:[\u4e00-\u9fa50-9Xx]{0,4})伤害(?![时后，。])/.test(source)) {
    issues.push({
      id: 'DAMAGE_TIMING_HINT',
      code: 'DAMAGE_TIMING_HINT',
      severity: 'info',
      message: '“造成伤害”后通常需明确触发时机（如“造成伤害时”或“造成伤害后”）。',
      fixable: false,
    });
  }

  const parsed = parseSgsSkills(source);
  for (const s of parsed) {
    if (s.body && !/[。！？!?】」]$/.test(s.body)) {
      issues.push({
        id: `MISSING_PERIOD_${s.name}`,
        code: 'MISSING_PERIOD',
        severity: 'info',
        message: `技能【${s.name}】描述末尾建议补充句号“。”，避免多段结算歧义。`,
        fixable: false,
      });
    }
    if (Array.from(s.body).length > 130) {
      issues.push({
        id: `LONG_SKILL_${s.name}`,
        code: 'LONG_SKILL',
        severity: 'info',
        message: `技能【${s.name}】正文超过 130 字，可酌情拆句提升实卡可读性。`,
        fixable: false,
      });
    }
  }

  return issues;
}

/**
 * 一键应用所有无歧义的规范用语替换
 */
export function applySafeSgsFixes(text: string): { text: string; fixedCount: number } {
  let next = text;
  let fixedCount = 0;
  for (const rule of SAFE_RULES) {
    const matches = next.match(rule.pattern);
    rule.pattern.lastIndex = 0;
    if (matches && matches.length > 0) {
      fixedCount += matches.length;
      next = next.replace(rule.pattern, rule.replace);
      rule.pattern.lastIndex = 0;
    }
  }
  return { text: next, fixedCount };
}

/**
 * 提取标题与技能正文中的武将名/技能名，供服务端撞名查重接口检索
 */
export function extractCheckTerms(title: string | undefined, text: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const clean = raw.trim().replace(/^《|》$/g, '');
    const len = Array.from(clean).length;
    if (len < 1 || len > 16 || META_PREFIX_STOP.has(clean) || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  if (title) add(title);
  const titleLine = (text || '').match(/(?:武将名?|姓名)[：:]\s*([^\s，。,/\\]+)/);
  if (titleLine?.[1]) add(titleLine[1]);
  for (const s of parseSgsSkills(text)) {
    add(s.name);
    if (result.length >= 6) break;
  }
  return result.slice(0, 6);
}
