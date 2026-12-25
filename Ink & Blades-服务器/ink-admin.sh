#!/usr/bin/env bash
set -Eeuo pipefail

usage() {
  cat <<'EOF'
用法
  sudo ink-admin update                       同步网页、服务端和 Windows、安卓安装包
  sudo ink-admin audit-combat 昵称            只读核查选手的倒地、同分判定和资金流水
  sudo ink-admin restore-tianren-h2           恢复报名 25 号天任或补选第三局第三轮 H2
  sudo ink-admin users [UID]                  显示注册人数及 UID、昵称、QQ 号，或查询指定 UID
  sudo ink-admin reset-password UID           交互式设置新密码，退出该账号的现有会话
  sudo ink-admin groups                       列出群号和群名
  sudo ink-admin chat 群号 [条数] [早于消息ID]  查看群聊记录，默认 50 条，最多 500 条

查询结果以 JSON 输出。群聊按消息 ID 从小到大排列。
查询更早的记录时，将本页最小的消息 ID 传为最后一个参数。
EOF
}

case "${1:-help}" in
  help|-h|--help) usage; exit 0 ;;
  backup|backups|restore|rollback|update|audit-combat|restore-tianren-h2|users|groups|chat|reset-password) ;;
  *) usage >&2; exit 2 ;;
esac

if (( EUID != 0 )); then
  echo '请用 sudo 运行此命令。' >&2
  exit 1
fi

case "$1" in
  backup|backups|restore|rollback) exec bash /opt/sjd-action/maintenance.sh "$@" ;;
esac
if [[ "$1" == update ]]; then
  if (( $# != 1 )); then usage >&2; exit 2; fi
  umask 077
  exec 9>/run/lock/sjd-action-update.lock
  if ! flock -n 9; then
    echo '已有 Ink & Blades 更新正在进行。' >&2
    exit 1
  fi
  checkout="$(mktemp -d)"
  trap 'rm -rf -- "$checkout"' EXIT
  git clone --depth 1 --single-branch --branch main -- \
    https://github.com/Romantic111/Ink-Blades.git "$checkout"
  revision="$(git -C "$checkout" rev-parse HEAD)"
  bash "$checkout/Ink & Blades-服务器/update-platform.sh"
  printf '已部署 GitHub main %s\n' "$revision"
  exit 0
fi

node_bin=/opt/sjd-action/runtime/bin/node
if [[ ! -x "$node_bin" ]]; then node_bin="$(command -v node)"; fi
if [[ "$1" == audit-combat ]]; then
  [[ $# == 2 ]] || exit 2
  exec "$node_bin" /opt/sjd-action/audit-combat.mjs "$2"
fi
if [[ "$1" == restore-tianren-h2 ]]; then
  [[ $# == 1 ]] || exit 2
  exec "$node_bin" /opt/sjd-action/restore-tianren.mjs
fi

if [[ "$1" == reset-password ]]; then
  set +x
  if (( $# != 2 )) || [[ ! "$2" =~ ^[0-9]+$ ]]; then usage >&2; exit 2; fi
  if ! { exec 3<>/dev/tty; } 2>/dev/null; then
    echo '请在交互式终端运行密码重置命令。' >&2
    exit 1
  fi
  IFS= read -r -s -p '新密码（8–128 位）：' password <&3 || exit 1
  printf '\n' >&3
  IFS= read -r -s -p '再次输入新密码：' confirmation <&3 || exit 1
  printf '\n' >&3
  if [[ "$password" != "$confirmation" ]]; then
    echo '两次输入的密码不一致。' >&2
    exit 1
  fi
  printf '%s' "$password" | "$node_bin" /opt/sjd-action/reset-password.mjs "$2"
  exit 0
fi

"$node_bin" --input-type=module - "$@" <<'NODE'
import { DatabaseSync } from 'node:sqlite';

function positiveInteger(value, label, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!/^[0-9]+$/.test(value) || !Number.isSafeInteger(number) || number < 1 || number > max) {
    throw new Error(`${label}须为 1 至 ${max} 的整数。`);
  }
  return number;
}

const [command, ...args] = process.argv.slice(2);
try {
  const maxArgs = { users: 1, groups: 0, chat: 3 }[command];
  if (args.length > maxArgs || (command === 'chat' && args.length === 0)) {
    throw new Error('参数数量有误。请运行 ink-admin --help 查看用法。');
  }
  const uid = command === 'users' && args.length ? positiveInteger(args[0], 'UID') : null;
  const groupNo = command === 'chat' ? positiveInteger(args[0], '群号') : null;
  const limit = command === 'chat' ? positiveInteger(args[1] ?? '50', '条数', 500) : null;
  const before = command === 'chat' && args.length === 3
    ? positiveInteger(args[2], '消息 ID') : null;

  const db = new DatabaseSync('/var/lib/sjd-action/competition.sqlite', { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000');
    let result;
    if (command === 'users') {
      const users = uid === null
        ? db.prepare('SELECT uid, nickname, qq FROM platform_user ORDER BY uid').all()
        : db.prepare('SELECT uid, nickname, qq FROM platform_user WHERE uid = ?').all(uid);
      if (uid !== null && users.length === 0) throw new Error(`找不到 UID ${uid}。`);
      const total = uid === null ? users.length : db.prepare('SELECT COUNT(*) AS total FROM platform_user').get().total;
      result = { total, users };
    } else if (command === 'groups') {
      result = db.prepare('SELECT group_no AS groupNo, name FROM chat_group ORDER BY group_no').all();
    } else {
      const group = db.prepare('SELECT id, group_no AS groupNo, name FROM chat_group WHERE group_no = ?').get(groupNo);
      if (!group) throw new Error(`找不到群号 ${groupNo}。`);
      const cursorFilter = before === null ? '' : 'AND m.id < ?';
      const parameters = before === null ? [group.id, limit] : [group.id, before, limit];
      const messages = db.prepare(`
        SELECT m.id, u.uid, u.nickname, m.body, m.posted
        FROM chat_group_msg m JOIN platform_user u ON u.id = m.sender
        WHERE m.group_id = ? ${cursorFilter}
        ORDER BY m.id DESC LIMIT ?
      `).all(...parameters).reverse().map(({ posted, ...message }) => ({
        ...message, postedAt: new Date(posted).toISOString(),
      }));
      result = { groupNo: group.groupNo, name: group.name, messages };
    }
    console.log(JSON.stringify(result, null, 2).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
      character => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0')));
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
NODE
