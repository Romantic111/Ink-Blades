-- 1. 在原格子复活「天任（报名 25）」（第二轮未选格被判弃权，保留原有 game_player.cell 与 cash）
DELETE FROM submission_forfeit
WHERE player IN (
  SELECT token FROM registration WHERE id = 25 AND nickname = '天任'
);
--> statement-breakpoint
UPDATE game_player
SET withdrawn_round = NULL,
    down_round = NULL,
    eliminated_round = NULL,
    carried = NULL
WHERE token IN (
  SELECT token FROM registration WHERE id = 25 AND nickname = '天任'
);
--> statement-breakpoint
UPDATE registration
SET status = 'approved'
WHERE id = 25 AND nickname = '天任' AND status = 'cancelled';
--> statement-breakpoint
-- 若原小队因退赛已被删除且队伍名未冲突，则重建原小队
INSERT OR IGNORE INTO contest_team(captain, name, name_key, size, matching)
SELECT u.id, COALESCE(NULLIF(TRIM(p.team_name), ''), r.team), lower(COALESCE(NULLIF(TRIM(p.team_name), ''), r.team)), 1, 0
FROM registration r
JOIN game_player p ON p.token = r.token
JOIN platform_user u ON COALESCE(u.legacy_token, u.id) = r.token
WHERE r.id = 25 AND r.nickname = '天任'
  AND TRIM(COALESCE(NULLIF(TRIM(p.team_name), ''), r.team)) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM contest_team t
    WHERE t.name_key = lower(COALESCE(NULLIF(TRIM(p.team_name), ''), r.team))
  )
  AND NOT EXISTS (SELECT 1 FROM contest_team t WHERE t.captain = u.id)
  AND NOT EXISTS (SELECT 1 FROM contest_member m WHERE m.user_id = u.id);
--> statement-breakpoint
-- 重新将天任加回原小队成员表
INSERT OR IGNORE INTO contest_member(user_id, team_id, operator)
SELECT u.id, t.id, r.operator
FROM registration r
JOIN game_player p ON p.token = r.token
JOIN platform_user u ON COALESCE(u.legacy_token, u.id) = r.token
JOIN contest_team t ON t.name_key = lower(COALESCE(NULLIF(TRIM(p.team_name), ''), r.team))
WHERE r.id = 25 AND r.nickname = '天任'
  AND NOT EXISTS (SELECT 1 FROM contest_member m WHERE m.user_id = u.id)
  AND (SELECT COUNT(*) FROM contest_member m WHERE m.team_id = t.id) < 3
  AND NOT EXISTS (
    SELECT 1 FROM contest_member m WHERE m.team_id = t.id AND m.operator = r.operator
  );
--> statement-breakpoint
-- 同步更新原小队人数 size
UPDATE contest_team
SET size = (SELECT COUNT(*) FROM contest_member m WHERE m.team_id = contest_team.id),
    matching = 0
WHERE id IN (
  SELECT m.team_id
  FROM contest_member m
  JOIN platform_user u ON u.id = m.user_id
  JOIN registration r ON r.token = COALESCE(u.legacy_token, u.id)
  WHERE r.id = 25 AND r.nickname = '天任'
)
  AND (SELECT COUNT(*) FROM contest_member m WHERE m.team_id = contest_team.id) BETWEEN 1 AND 3;
--> statement-breakpoint
-- 同步该小队所有成员报名记录中的 teammate1 / teammate2 QQ
UPDATE registration
SET teammate1 = COALESCE((
      SELECT r2.qq
      FROM contest_member m1
      JOIN platform_user u1 ON u1.id = m1.user_id
      JOIN contest_member m2 ON m2.team_id = m1.team_id AND m2.user_id <> m1.user_id
      JOIN platform_user u2 ON u2.id = m2.user_id
      JOIN registration r2 ON r2.token = COALESCE(u2.legacy_token, u2.id)
      WHERE COALESCE(u1.legacy_token, u1.id) = registration.token
      ORDER BY m2.rowid ASC
      LIMIT 1 OFFSET 0
    ), ''),
    teammate2 = COALESCE((
      SELECT r2.qq
      FROM contest_member m1
      JOIN platform_user u1 ON u1.id = m1.user_id
      JOIN contest_member m2 ON m2.team_id = m1.team_id AND m2.user_id <> m1.user_id
      JOIN platform_user u2 ON u2.id = m2.user_id
      JOIN registration r2 ON r2.token = COALESCE(u2.legacy_token, u2.id)
      WHERE COALESCE(u1.legacy_token, u1.id) = registration.token
      ORDER BY m2.rowid ASC
      LIMIT 1 OFFSET 1
    ), '')
WHERE token IN (
  SELECT COALESCE(u.legacy_token, u.id)
  FROM contest_member m
  JOIN platform_user u ON u.id = m.user_id
  WHERE m.team_id IN (
    SELECT m0.team_id
    FROM contest_member m0
    JOIN platform_user u0 ON u0.id = m0.user_id
    JOIN registration r0 ON r0.token = COALESCE(u0.legacy_token, u0.id)
    WHERE r0.id = 25 AND r0.nickname = '天任'
  )
);
--> statement-breakpoint
-- 2. 将荣誉殿堂已入库的「第X局 · 第Y轮」统一清洗为「第一轮、第二轮…」（不再分局）
WITH round_map(num, zh) AS (
  VALUES
    ('1','第一轮'),('2','第二轮'),('3','第三轮'),('4','第四轮'),('5','第五轮'),
    ('6','第六轮'),('7','第七轮'),('8','第八轮'),('9','第九轮'),('10','第十轮'),
    ('11','第十一轮'),('12','第十二轮'),('13','第十三轮'),('14','第十四轮'),('15','第十五轮'),
    ('16','第十六轮'),('17','第十七轮'),('18','第十八轮'),('19','第十九轮'),('20','第二十轮'),
    ('21','第二十一轮'),('22','第二十二轮'),('23','第二十三轮'),('24','第二十四轮'),('25','第二十五轮'),
    ('26','第二十六轮'),('27','第二十七轮'),('28','第二十八轮'),('29','第二十九轮'),('30','第三十轮')
)
UPDATE contest_archive_entry
SET award_title = (
  SELECT rm.zh
  FROM round_map rm
  WHERE contest_archive_entry.award_title LIKE '%第' || rm.num || '轮'
  ORDER BY length(rm.num) DESC
  LIMIT 1
)
WHERE (award_title LIKE '第%局%第%轮' OR award_title GLOB '第[0-9]*轮')
  AND EXISTS (
    SELECT 1 FROM round_map rm WHERE contest_archive_entry.award_title LIKE '%第' || rm.num || '轮'
  );
