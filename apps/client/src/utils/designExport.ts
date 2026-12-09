/**
 * 生成主办工作台导出的「三角D行动-投稿设计.xlsx」工作簿（移植自 web review/design-export.js）
 */
export interface ExportDesignRow {
  playerId: string | number;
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
}

export function buildDesignsWorkbook(designs: ExportDesignRow[]): Blob {
  const xml = (value: unknown) =>
    String(value ?? '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));

  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageNs = 'http://schemas.openxmlformats.org/package/2006';
  const keys: Array<keyof ExportDesignRow> = [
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
  const records: Array<Array<string | number>> = [
    ['选手 ID', '匿名卷号', '场次', '轮次', '格位', '题目类型', '题目', '武将名', '血量', '称号', '技能描述', 'FAQ', '设计思路', '设计说明', '设计思路（旧版）'],
    ...designs.map((row) => keys.map((key) => row[key] ?? '')),
  ];

  const rows = records
    .map((record, index) => {
      const row = index + 1;
      return (
        `<row r="${row}">` +
        record
          .map((value, column) => {
            const id = String.fromCharCode(65 + column) + row;
            return typeof value === 'number'
              ? `<c r="${id}"><v>${value}</v></c>`
              : `<c r="${id}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
          })
          .join('') +
        '</row>'
      );
    })
    .join('');

  const files: Record<string, string> = {
    '[Content_Types].xml': `<Types xmlns="${packageNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}" xmlns:r="${office}"><sheets><sheet name="投稿设计" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="2" width="25" customWidth="1"/><col min="3" max="5" width="9" customWidth="1"/><col min="6" max="10" width="24" customWidth="1"/><col min="11" max="15" width="38" customWidth="1"/></cols><sheetData>${rows}</sheetData><autoFilter ref="A1:O${records.length}"/></worksheet>`,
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
