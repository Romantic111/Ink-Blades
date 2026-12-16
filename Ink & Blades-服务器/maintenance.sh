#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
root=/var/backups/ink-blades
app=/opt/sjd-action
data=/var/lib/sjd-action
db=$data/competition.sqlite
node_bin=$app/runtime/bin/node
[[ -x "$node_bin" ]] || node_bin="$(command -v node)"
exec 9>/run/lock/sjd-action-update.lock
flock -n 9 || exit 1
install -d -m 0700 "$root"
snapshot(){
  local dest="$root/$(date +%Y%m%d-%H%M%S)-$$.sqlite"
  "$node_bin" --input-type=module - "$db" "$dest" <<'NODE'
import { DatabaseSync, backup } from 'node:sqlite';
const db=new DatabaseSync(process.argv[2],{readOnly:true});
await backup(db,process.argv[3]);
db.close();
NODE
  echo "$dest"
}
case "$1" in
  backup)
    snapshot
    find "$root" -maxdepth 1 -type f -name '????????-??????-*.sqlite' -mtime +14 -delete
    exit ;;
  backups)
    ls -lt "$root"
    ls -dt /var/backups/sjd-action.* || true
    exit ;;
  restore)
    [[ "$2" =~ ^[0-9]{8}-[0-9]{6}-[0-9]+\.sqlite$ ]]
    src="$root/$2"
    [[ -f "$src" && ! -L "$src" ]]
    "$node_bin" -e 'const d=new (require("node:sqlite").DatabaseSync)(process.argv[1],{readOnly:true});if(d.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||!d.prepare("SELECT 1 FROM migration LIMIT 1").get())process.exit(1)' "$src" ;;
  rollback)
    [[ "$2" =~ ^sjd-action\.[a-zA-Z0-9]+$ ]]
    src="/var/backups/$2/program"
    [[ -f "$src/server.mjs" && -d "$src/client-hot" && ! -L "$src" ]] ;;
  *) exit 2 ;;
esac
echo "即将执行 $1 $2，请输入 CONFIRM 确认"
read -r answer
[[ "$answer" == CONFIRM ]]
stage=$(mktemp -d /var/backups/ib-recovery.XXXXXX)
systemctl stop sjd-action
trap 'systemctl start sjd-action' EXIT
cp -a "$data" "$stage/data"
cp -a "$app" "$stage/program"
recover(){
  trap - ERR
  systemctl stop sjd-action || true
  cp -a "$stage/program/." "$app/"
  rm -f "$db-wal" "$db-shm"
  cp -a "$stage/data/." "$data/"
  echo "恢复失败，已回退。保留备份 $stage" >&2
  exit 1
}
trap recover ERR
if [[ "$1" == restore ]]; then
  rm -f "$db-wal" "$db-shm"
  install -m 0600 -o "$(stat -c %u "$db")" -g "$(stat -c %g "$db")" "$src" "$db"
  "$node_bin" -e 'const d=new (require("node:sqlite").DatabaseSync)(process.argv[1]);d.exec("DELETE FROM platform_session");d.close()' "$db"
else
  cp -a "$src/." "$app/"
fi
systemctl start sjd-action
curl -fsS --retry 12 --retry-connrefused --retry-delay 1 http://127.0.0.1:8765/api/platform/session >/dev/null
trap - ERR EXIT
echo "操作完成，备份 $stage"
