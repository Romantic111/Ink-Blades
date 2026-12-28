#!/usr/bin/env bash
set -Eeuo pipefail

app_dir=/opt/sjd-action
data_dir=/var/lib/sjd-action
service=sjd-action.service
port=8765
source_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
files=(server.mjs site.mjs 0000_review.sql 0001_registration.sql 0002_game.sql 0003_map_version.sql 0004_matches.sql 0005_action_rules.sql 0006_switch_tasks.sql 0007_platform.sql 0008_profile.sql 0009_field_actions.sql 0010_complete_rules.sql platform.mjs reset-password.mjs field-actions.mjs complete-rules.mjs teams-social.mjs 0011_teams_social.sql 0012_recruitment.sql 0013_community_feed.sql 0014_social_community.sql 0015_group_chat.sql 0016_columns.sql 0017_chat_inbox.sql 0018_group_profile_contacts.sql 0019_chat_enhancements.sql 0020_plaza_enhancements.sql 0021_chat_attachments.sql 0022_game_round_automation.sql 0023_first_task_revision.sql 0024_question_revision.sql community-feed.mjs group-chat.mjs columns.mjs chat-enhancements.mjs plaza-enhancements.mjs moments-api.mjs client-updater.mjs client-releases.json ai-bot.mjs daqiao-avatar.png)
files+=(0025_platform_expansion.sql 0026_moderator_roles.sql 0027_password_recovery.sql 0028_season_jingqi_and_s2.sql 0029_archive_card_fields.sql 0030_archive_skills_json.sql 0031_archive_normalize_hp.sql 0032_archive_round_labels.sql 0033_archive_supplement_entries.sql 0034_archive_card_images_entries.sql 0035_submission_card_fields.sql 0036_round_extra_submission_fields.sql 0037_reopen_uid_9417_9145_edit.sql 0038_ai_bot_settings.sql 0039_submission_deadlines.sql 0040_plaza_featured_sections.sql platform-expansion.mjs chat-quote.mjs)

files+=(audit-combat.mjs 0055_open_design_score_comment.sql 0054_portfolio_custom_faction.sql 0053_open_design_prize.sql 0052_open_design.sql open-design.mjs 0051_match_merge.sql match-merge.mjs restore-tianren.mjs community-tools.mjs 0041_community_tools.sql 0042_archive_source.sql 0043_hub.sql 0044_event_requests.sql 0045_diy_reactions_and_xp.sql 0046_submission_time.sql 0047_bot_dm.sql 0048_workshop.sql 0049_workshop_versions.sql 0050_revive_tianren_and_archive_rounds.sql diy-xp.mjs hub.mjs maintenance.sh web-maintenance.sh correct-round-two.mjs)

if [[ "$EUID" != 0 ]]; then
  echo "Run with sudo bash update.sh" >&2
  exit 1
fi
test -f "$app_dir/server.mjs"
test -f "$app_dir/site.mjs"
test -f /etc/sjd-action.env
command -v curl >/dev/null
node_bin=/opt/sjd-action/runtime/bin/node
if [[ ! -x "$node_bin" ]]; then node_bin="$(command -v node)"; fi
"$node_bin" -e "require('node:sqlite')"
"$node_bin" --check "$source_dir/server.mjs"
"$node_bin" --check "$source_dir/site.mjs"
for file in "${files[@]}"; do test -f "$source_dir/$file"; done
test -f "$source_dir/ink-admin.sh"
# 停服之前核对发布包，避免只部署新版接口而继续提供旧页面。
"$node_bin" "$source_dir/../build-ui.mjs" --verify-hot-bundle
ui_hash=$("$node_bin" -p 'require(process.argv[1]).hash' "$source_dir/client-hot/manifest.json")

# 在现有服务仍运行时预取版本化安装包，不执行环境文件中的代码。
downloads_dir=$(sed -nE 's/^[[:space:]]*TRID_DOWNLOADS_DIR[[:space:]]*=[[:space:]]*(.*)$/\1/p' /etc/sjd-action.env | tail -n 1)
downloads_dir=${downloads_dir%\"}
downloads_dir=${downloads_dir#\"}
downloads_dir=${downloads_dir%\'}
downloads_dir=${downloads_dir#\'}
"$node_bin" "$source_dir/sync-installers.mjs" "${downloads_dir:-$app_dir/downloads}"

umask 077
backup="$(mktemp -d /var/backups/sjd-action.XXXXXX)"
mkdir "$backup/program"
for file in "${files[@]}"; do
  if [[ -e "$app_dir/$file" ]]; then cp -a -- "$app_dir/$file" "$backup/program/"; fi
done
if [[ -d "$app_dir/client-hot" ]]; then
  cp -a -- "$app_dir/client-hot" "$backup/program/client-hot"
fi
systemctl stop "$service"

restore_program() {
  trap - ERR
  systemctl stop "$service" || true
  for file in "${files[@]}"; do
    if [[ -e "$backup/program/$file" ]]; then cp -a -- "$backup/program/$file" "$app_dir/"; else rm -f -- "$app_dir/$file"; fi
  done
  if [[ -d "$backup/program/client-hot" ]]; then
    rm -rf -- "$app_dir/client-hot"
    cp -a -- "$backup/program/client-hot" "$app_dir/client-hot"
  else
    rm -rf -- "$app_dir/client-hot"
  fi
  if [[ -f "$backup/data/competition.sqlite" ]]; then
    for file in competition.sqlite competition.sqlite-wal competition.sqlite-shm; do
      if [[ -e "$data_dir/$file" ]]; then mv -- "$data_dir/$file" "$backup/failed-$file"; fi
      if [[ -e "$backup/data/$file" ]]; then cp -a -- "$backup/data/$file" "$data_dir/"; fi
    done
  fi
  systemctl start "$service" || true
  echo "Update failed. Previous program restored. Backup: $backup" >&2
  exit 1
}
trap restore_program ERR
if [[ -d "$data_dir" ]]; then cp -a -- "$data_dir" "$backup/data"; fi
for file in "${files[@]}"; do
  install -m 0644 -- "$source_dir/$file" "$app_dir/$file"
done
if [[ -d "$source_dir/client-hot" ]]; then
  rm -rf -- "$app_dir/client-hot"
  cp -a -- "$source_dir/client-hot" "$app_dir/client-hot"
  chmod -R a+rX -- "$app_dir/client-hot"
fi
# 停服备份完成后再纠偏，后续健康检查失败时连同数据库一起恢复。
if [[ -f "$backup/data/competition.sqlite" ]]; then
  TRID_DATA="$data_dir" "$node_bin" "$app_dir/correct-round-two.mjs" --apply --deployment
fi
systemctl start "$service"
healthy=false
for attempt in {1..20}; do
  if curl -fs --max-time 2 "http://127.0.0.1:$port/api/client/update" | grep -F "\"hash\":\"$ui_hash\"" >/dev/null &&
    curl -fsS --max-time 2 "http://127.0.0.1:$port/client-hot/index.html" | cmp -s - "$source_dir/client-hot/index.html" &&
    curl -fsS --max-time 2 "http://127.0.0.1:$port/review/" | grep -F 'id="review-access"' >/dev/null &&
    curl -fsS --max-time 2 "http://127.0.0.1:$port/profile.html" | grep -F 'id="profile-card"' >/dev/null &&
    curl -fsS --max-time 2 "http://127.0.0.1:$port/api/platform/session" | grep -F '"user":null' >/dev/null; then
    if ! curl -fs --max-time 10 "http://127.0.0.1:$port/api/client/update" | "$node_bin" "$source_dir/sync-installers.mjs" --verify; then
      sleep 1
      continue
    fi
    healthy=true
    break
  fi
  sleep 1
done
if [[ "$healthy" != true ]]; then
  journalctl -u "$service" -n 20 --no-pager || true
  restore_program
fi
trap - ERR
install -m 0755 -- "$source_dir/ink-admin.sh" /usr/local/bin/ink-admin
install -m 0755 "$source_dir/web-maintenance.sh" /usr/local/lib/ink-web-maintenance
basename "$backup" >/var/backups/ink-last-program
cat >/etc/systemd/system/ink-backup.service <<'UNIT'
[Unit]
Description=Ink database snapshot
[Service]
Type=oneshot
ExecStart=/usr/local/bin/ink-admin backup
UNIT
cat >/etc/systemd/system/ink-backup.timer <<'UNIT'
[Unit]
Description=Daily Ink snapshot
[Timer]
OnCalendar=*-*-* 20:00:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now ink-backup.timer || echo "未启用定时备份，请检查 systemd"
echo "网页与服务端已同步，网页包 $ui_hash。"
echo "Update complete. Backup: $backup"
