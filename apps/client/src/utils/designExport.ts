/**
 * 生成主办工作台导出的「三角D行动-投稿设计.xlsx」工作簿（含作品总表与评委评分明细）
 */
export interface ExportDesignScore {
  judge: string;
  base?: number | null;
  spirit?: number | null;
  decision?: string | null;
  comment?: string | null;
}

export interface ExportDesignRow {
  playerId: string | number;
  nickname?: string;
  operator?: string;
  code: string;
  match: number;
  round: number;
  cell: string;
  topicType: string;
  prompt: string;
  generalName?: string;
  hp?: string;
  title?: string;
  skill: string;
  faq?: string;
  designIdea?: string;
  explanation: string;
  example: string;
  scores?: ExportDesignScore[];
}

/**
 * 将 0 起始的列序号转换为标准 Excel 列名（0 -> A, 25 -> Z, 26 -> AA）
 */
export function excelColName(index: number): string {
  let n = index + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));
}

function formatJudgeScoreCell(score: ExportDesignScore | undefined): string | number {
  if (!score) return '';
  if (score.decision === 'disqualified') return '不合格';
  if (typeof score.base !== 'number' || Number.isNaN(score.base)) return '';
  const spirit = typeof score.spirit === 'number' && !Number.isNaN(score.spirit) ? score.spirit : 0;
  if (spirit !== 0) {
    return `${score.base}（豪意 ${spirit > 0 ? '+' : ''}${spirit}）`;
  }
  return score.base;
}

function summarizeDesignScores(scores: ExportDesignScore[]): { total: string | number; conclusion: string } {
  if (!scores.length) {
    return { total: '', conclusion: '未评分' };
  }
  if (scores.some((s) => s.decision === 'disqualified')) {
    return { total: '不合格', conclusion: '不合格' };
  }
  const sum = scores.reduce((acc, s) => acc + Number(s.base ?? 0), 0);
  return { total: Number(sum.toFixed(2)), conclusion: '合格' };
}

function buildWorksheetXml(
  ns: string,
  records: Array<Array<string | number>>,
  colWidths: number[]
): string {
  const rowsXml = records
    .map((record, rowIdx) => {
      const rowNum = rowIdx + 1;
      const cellsXml = record
        .map((value, colIdx) => {
          const ref = excelColName(colIdx) + rowNum;
          return typeof value === 'number' && Number.isFinite(value)
            ? `<c r="${ref}"><v>${value}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const colsXml = colWidths
    .map((width, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`)
    .join('');
  const lastCol = excelColName(Math.max(0, (records[0]?.length ?? 1) - 1));

  return `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${colsXml}</cols><sheetData>${rowsXml}</sheetData><autoFilter ref="A1:${lastCol}${records.length}"/></worksheet>`;
}

export function buildDesignsWorkbook(designs: ExportDesignRow[], judgeNames: string[] = []): Blob {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006';

  // 合并接口下发的评委名单与作品历史评分中出现过的评委名，确保跨届改名或调整后不丢列
  const judgeSet = new Set<string>();
  for (const name of judgeNames) {
    const clean = name.trim();
    if (clean) judgeSet.add(clean);
  }
  for (const row of designs) {
    for (const s of row.scores ?? []) {
      const clean = (s.judge || '').trim();
      if (clean) judgeSet.add(clean);
    }
  }
  const allJudges = Array.from(judgeSet);

  const baseKeys: Array<keyof ExportDesignRow> = [
    'playerId',
    'code',
    'match',
    'round',
    'cell',
    'topicType',
    'prompt',
    'generalName',
    'hp',
    'title',
    'skill',
    'faq',
    'designIdea',
    'explanation',
    'example',
  ];

  // Sheet 1：投稿设计总表（原 15 列 + 选手昵称 / 基础总分 / 评审结论 + 每位评委的打分与评语列）
  const sheet1Header: Array<string | number> = [
    '选手 ID',
    '匿名卷号',
    '场次',
    '轮次',
    '格位',
    '题目类型',
    '题目',
    '武将名',
    '血量',
    '称号',
    '技能描述',
    'FAQ',
    '设计思路',
    '设计说明',
    '设计思路（旧版）',
    '选手昵称',
    '基础总分',
    '评审结论',
    ...allJudges.flatMap((judge) => [`${judge}·打分`, `${judge}·评语`]),
  ];

  const sheet1Rows: Array<Array<string | number>> = designs.map((row) => {
    const scoreList = row.scores ?? [];
    const byJudge = new Map<string, ExportDesignScore>();
    for (const item of scoreList) {
      byJudge.set((item.judge || '').trim(), item);
    }
    const summary = summarizeDesignScores(scoreList);
    return [
      ...baseKeys.map((key) => (row[key] as string | number | undefined) ?? ''),
      row.nickname ?? '',
      summary.total,
      summary.conclusion,
      ...allJudges.flatMap((judge) => {
        const s = byJudge.get(judge);
        return [formatJudgeScoreCell(s), s?.comment ?? ''];
      }),
    ];
  });

  const sheet1Widths = [
    22, 24, 9, 9, 9,
    14, 24, 18, 10, 18,
    38, 28, 34, 34, 34,
    18, 12, 12,
    ...allJudges.flatMap(() => [18, 36]),
  ];

  // Sheet 2：评委评分明细表（每位评委对每件作品的逐条打分与评语）
  const sheet2Header: Array<string | number> = [
    '选手 ID',
    '选手昵称',
    '匿名卷号',
    '场次',
    '轮次',
    '格位',
    '题目类型',
    '武将名',
    '评委',
    '评审结论',
    '基础分',
    '豪意值',
    '评语',
  ];
  const sheet2Rows: Array<Array<string | number>> = [];
  for (const row of designs) {
    for (const s of row.scores ?? []) {
      sheet2Rows.push([
        row.playerId ?? '',
        row.nickname ?? '',
        row.code ?? '',
        row.match,
        row.round,
        row.cell ?? '',
        row.topicType ?? '',
        row.generalName ?? '',
        s.judge ?? '',
        s.decision === 'disqualified' ? '不合格' : '合格',
        typeof s.base === 'number' ? s.base : '',
        typeof s.spirit === 'number' ? s.spirit : '',
        s.comment ?? '',
      ]);
    }
  }
  const sheet2Widths = [18, 18, 24, 9, 9, 9, 12, 18, 16, 12, 10, 10, 46];

  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${packageNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="投稿设计" sheetId="1" r:id="rId1"/><sheet name="评委评分明细" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': buildWorksheetXml(ns, [sheet1Header, ...sheet1Rows], sheet1Widths),
    'xl/worksheets/sheet2.xml': buildWorksheetXml(ns, [sheet2Header, ...sheet2Rows], sheet2Widths),
  };

  const encode = new TextEncoder();
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let val = n;
    for (let bit = 0; bit < 8; bit++) {
      val = (val >>> 1) ^ ((val & 1) ? 0xedb88320 : 0);
    }
    return val;
  });
  const header = (size: number) => new DataView(new ArrayBuffer(size));
  const entries: ArrayBuffer[] = [];
  const directory: ArrayBuffer[] = [];
  let offset = 0;

  for (const [name, body] of Object.entries(files)) {
    const path = encode.encode(name);
    const data = encode.encode('<?xml version="1.0" encoding="UTF-8"?>' + body);
    let crc = 0xffffffff;
    for (const value of data) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ value) & 255];
    }
    crc ^= 0xffffffff;

    const local = header(30);
    const central = header(46);
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, path.length, true);

    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, path.length, true);
    central.setUint32(42, offset, true);

    entries.push(local.buffer, path.buffer as ArrayBuffer, data.buffer as ArrayBuffer);
    directory.push(central.buffer, path.buffer as ArrayBuffer);
    offset += local.byteLength + path.length + data.length;
  }

  const end = header(22);
  const count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, directory.reduce((size, part) => size + part.byteLength, 0), true);
  end.setUint32(16, offset, true);

  return new Blob([...entries, ...directory, end.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
