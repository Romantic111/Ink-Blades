// 社区点评与每日一题激励闭环（幂等发放经验与「审稿达人」自动勋章）

/**
 * 幂等记录经验事件并增加用户 XP；同一 (userId, kind, refKey) 仅生效一次
 */
export function awardCommunityXp(db, { userId, kind, refKey, xp, now = Date.now() }) {
  if (!userId || !kind || !refKey || !(xp > 0)) {
    return { awarded: false, xp: 0 };
  }
  const meta = db
    .prepare(
      'INSERT OR IGNORE INTO user_xp_event(user_id, kind, ref_key, xp, created_at) VALUES(?,?,?,?,?)',
    )
    .bind(userId, kind, String(refKey), Number(xp), now)
    .run().meta;
  if (!meta?.changes) {
    return { awarded: false, xp: 0 };
  }
  db.prepare('UPDATE platform_user SET xp = xp + ? WHERE id = ?').bind(Number(xp), userId).run();
  return { awarded: true, xp: Number(xp) };
}

/**
 * 累计被作者采纳的技能批注达到 5 次时，自动点亮「审稿达人」勋章并发送系统通知
 */
export function maybeGrantReviewerMedal(db, userId, now = Date.now()) {
  if (!userId) return false;
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM post_skill_note WHERE author_id=? AND adopted=1')
    .bind(userId)
    .first();
  if (Number(row?.n || 0) < 5) {
    return false;
  }
  const grant = db
    .prepare(
      `INSERT OR IGNORE INTO user_medal(user_id, code, label, tier, season_name, reason, granted_by, created_at)
       VALUES(?, 'diy_reviewer', '审稿达人', 'featured', 'Ink & Blades 社区', '技能批注获作者采纳满 5 次', NULL, ?)`,
    )
    .bind(userId, now)
    .run().meta;
  if (!grant?.changes) {
    return false;
  }
  db.prepare(
    `INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at)
     VALUES(?, 'medal', ?, ?, 'me', 'portfolio', 0, ?)`,
  )
    .bind(
      userId,
      '恭喜获得荣誉勋章：审稿达人',
      '你的技能批注已累计被作者采纳 5 次，感谢对社区作品打磨的贡献！',
      now,
    )
    .run();
  return true;
}
