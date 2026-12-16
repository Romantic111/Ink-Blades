#!/usr/bin/env bash
set -Eeuo pipefail
queue=/var/lib/sjd-action
case "$1" in
 enable)
   for job in update backup rollback; do
     cat >"/etc/systemd/system/ink-$job-request.path" <<UNIT
[Unit]
Description=Ink $job request
[Path]
PathExists=$queue/.ink-$job
[Install]
WantedBy=multi-user.target
UNIT
     cat >"/etc/systemd/system/ink-$job-request.service" <<UNIT
[Unit]
Description=Ink $job operation
[Service]
Type=oneshot
ExecStart=/usr/local/lib/ink-web-maintenance $job
TimeoutStartSec=600
UNIT
   done
   systemctl daemon-reload
   systemctl enable --now ink-{backup,update,rollback}-request.path
   touch /etc/ink-web-operations
   exit ;;
 disable)
   rm -f /etc/ink-web-operations
   systemctl disable --now ink-{backup,update,rollback}-request.path
   exit ;;
 update|backup|rollback) ;;
 *) exit 2 ;;
esac
[[ -f /etc/ink-web-operations ]]
rm -f -- "$queue/.ink-$1"
sleep 2
if [[ "$1" == rollback ]]; then
  read -r version </var/backups/ink-last-program
  printf 'CONFIRM\n' | /usr/local/bin/ink-admin rollback "$version"
else
  /usr/local/bin/ink-admin "$1"
fi
