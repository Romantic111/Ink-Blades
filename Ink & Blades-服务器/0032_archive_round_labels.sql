-- 为第一届·旌旗荣誉殿堂作品回填比赛轮次标签（用于按轮次筛选）
UPDATE contest_archive_entry
SET award_title = '多赛道'
WHERE season_id IN (SELECT id FROM contest_season WHERE slug = 's1-jingqi-history')
  AND work_title IN ('《未来的主人翁》', '遇罗克', '君士坦丁十一世');

UPDATE contest_archive_entry
SET award_title = work_title
WHERE season_id IN (SELECT id FROM contest_season WHERE slug = 's1-jingqi-history')
  AND work_title IN ('高洋', '刘宏', '东方不败', '王茂', '聂隐娘', '希尔瓦娜斯');
