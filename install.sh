#!/bin/sh
# Starts the runner now and at every login. Run it again after pulling code.
#   ./install.sh
#   ./install.sh --remove
set -eu

repo=$(cd "$(dirname "$0")" && pwd)
name=com.wealth-runner
out="$HOME/Library/LaunchAgents/$name.plist"
log="$HOME/Library/Logs/wealth-runner.log"
domain="gui/$(id -u)"

launchctl bootout "$domain/$name" 2>/dev/null || true
# bootout returns before the old process has exited, and starting it again in that window fails
i=0
while launchctl print "$domain/$name" >/dev/null 2>&1; do
  i=$((i + 1))
  [ "$i" -le 60 ] || { echo "$name did not stop within 30s" >&2; exit 1; }
  sleep 0.5
done

if [ "${1:-}" = "--remove" ]; then
  rm -f "$out"
  echo "removed $name"
  exit 0
fi

node=$(command -v node) || { echo "node not found on PATH" >&2; exit 2; }
"$node" --permission --allow-net -e 0 2>/dev/null || { echo "node is too old: price scripts need version 25 or later" >&2; exit 2; }
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
sed -e "s|__REPO__|$repo|g" -e "s|__NODE__|$node|g" -e "s|__LOG__|$log|g" "$repo/$name.plist" > "$out"
plutil -lint "$out" >/dev/null
launchctl bootstrap "$domain" "$out"
echo "installed $name: http://127.0.0.1:8771 (log: $log)"
