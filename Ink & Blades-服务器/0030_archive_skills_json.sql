-- 荣誉殿堂作品结构化技能列：每个技能独立存储，同时清除历史 summary 中的「技能一：」等前缀
ALTER TABLE contest_archive_entry ADD COLUMN skills_json TEXT NOT NULL DEFAULT '';

UPDATE contest_archive_entry
SET summary = replace(replace(replace(replace(summary, '技能一：', ''), '技能二：', ''), '技能三：', ''), '技能四：', '')
WHERE summary LIKE '%技能一：%' OR summary LIKE '%技能二：%' OR summary LIKE '%技能三：%' OR summary LIKE '%技能四：%';
