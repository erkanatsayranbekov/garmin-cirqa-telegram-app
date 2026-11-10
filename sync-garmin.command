#!/bin/zsh
set -eu
cd -- "${0:A:h}"
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
fi
if ! command -v node >/dev/null; then
  print -u2 "Для запуска требуется Node.js 20.19 или новее."
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  open -a Docker
  for i in {1..60}; do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
fi
docker compose up -d --wait
node --env-file=.env --import jiti/register scripts/migrate.ts
node --env-file=.env --import jiti/register scripts/sync-local.ts
