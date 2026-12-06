import type { FriendItem } from '@/api/schemas';

export const CONTACT_INDEX_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '#',
] as const;

const PINYIN_BOUNDARIES: Array<{ letter: string; sample: string }> = [
  { letter: 'A', sample: '阿' },
  { letter: 'B', sample: '芭' },
  { letter: 'C', sample: '擦' },
  { letter: 'D', sample: '搭' },
  { letter: 'E', sample: '蛾' },
  { letter: 'F', sample: '发' },
  { letter: 'G', sample: '噶' },
  { letter: 'H', sample: '哈' },
  { letter: 'J', sample: '击' },
  { letter: 'K', sample: '喀' },
  { letter: 'L', sample: '垃' },
  { letter: 'M', sample: '妈' },
  { letter: 'N', sample: '拿' },
  { letter: 'O', sample: '哦' },
  { letter: 'P', sample: '啪' },
  { letter: 'Q', sample: '期' },
  { letter: 'R', sample: '然' },
  { letter: 'S', sample: '撒' },
  { letter: 'T', sample: '塌' },
  { letter: 'W', sample: '挖' },
  { letter: 'X', sample: '昔' },
  { letter: 'Y', sample: '压' },
  { letter: 'Z', sample: '匝' },
];

const zhCollator = new Intl.Collator('zh-CN');

/** 提取联系人昵称的 A–Z / # 首字母分组标识（兼容英文与中文拼音首字母） */
export function getContactInitial(name: string): string {
  const firstChar = name.trim().charAt(0);
  if (!firstChar) return '#';
  const upper = firstChar.toUpperCase();
  if (/^[A-Z]$/.test(upper)) return upper;

  // 若非汉字（数字/符号/emoji），归入 #
  if (!/[\u4e00-\u9fff]/.test(firstChar)) return '#';

  for (let i = PINYIN_BOUNDARIES.length - 1; i >= 0; i -= 1) {
    const entry = PINYIN_BOUNDARIES[i];
    if (zhCollator.compare(firstChar, entry.sample) >= 0) {
      return entry.letter;
    }
  }
  return '#';
}

export interface ContactAlphaGroup {
  letter: string;
  items: FriendItem[];
}

/** 按 A–Z 与 # 对好友列表排序分组 */
export function groupFriendsAlphabetically(friends: FriendItem[]): ContactAlphaGroup[] {
  const buckets = new Map<string, FriendItem[]>();
  for (const friend of friends) {
    const letter = getContactInitial(friend.nickname);
    const list = buckets.get(letter) ?? [];
    list.push(friend);
    buckets.set(letter, list);
  }

  const ordered: ContactAlphaGroup[] = [];
  for (const letter of CONTACT_INDEX_LETTERS) {
    const list = buckets.get(letter);
    if (!list?.length) continue;
    list.sort((a, b) => zhCollator.compare(a.nickname, b.nickname));
    ordered.push({ letter, items: list });
  }
  return ordered;
}
