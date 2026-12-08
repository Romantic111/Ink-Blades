-- 荣誉殿堂血量字段归一化（同值简写），并按每表严格只进3人（同分取字数少者）精简至21件
UPDATE contest_archive_entry SET hp = '4' WHERE hp IN ('4/4', '4\4');
UPDATE contest_archive_entry SET hp = '3' WHERE hp IN ('3/3', '3\3');
UPDATE contest_archive_entry SET hp = '5' WHERE hp IN ('5/5', '5\5');
UPDATE contest_archive_entry SET hp = '2' WHERE hp IN ('2/2', '2\2');

DELETE FROM contest_archive_entry
WHERE season_id IN (SELECT id FROM contest_season WHERE slug = 's1-jingqi-history')
  AND (
    (work_title = '拓跋焘' AND author_name = '夕版月')
    OR (work_title = '东方不败' AND author_name = '花俏蛮娇')
    OR (work_title = '聂隐娘' AND author_name = '猫')
    OR (work_title = '希尔瓦娜斯' AND author_name IN ('重楼', '双汇唐中唐', '今天苍淇捏什么'))
  );

UPDATE contest_season
SET champion_summary = '已收录历次命题赛总分前三甲（每场严格前三，同分取字数较少者）共 21 件作品，版主可随时在荣誉殿堂或管理后台直接编辑增删。',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE slug = 's1-jingqi-history';
