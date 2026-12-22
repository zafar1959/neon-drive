#!/usr/bin/env bash
# Установка игры на чистый сервер Ubuntu 22.04/24.04. Повторный запуск обновляет игру, лиды сохраняются.
set -euo pipefail
REPO=https://github.com/zafar1959/neon-drive.git
BRANCH=${BRANCH:-claude/bold-ptolemy-l3q8t2}
DIR=/opt/neon-drive

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n\033[31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }
ask() { local v; read -r -p "$1: " v </dev/tty; v=${v//[[:space:]]/}; [[ $v != *[\'\$]* ]] || die "недопустимый символ в ответе"; printf '%s' "$v"; }

main() {
  [ "$(id -u)" = 0 ] || die "запустите от имени root"
  command -v apt-get >/dev/null || die "нужен сервер с Ubuntu"
  if [ ! -f "$DIR/coin-race/.env" ] && ss -ltnH '( sport = :80 or sport = :443 )' | grep -q .; then
    die "на сервере уже работает другой сайт. Возьмите чистый сервер"
  fi

  say "1/4. Устанавливаю программы (пара минут)"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq git curl docker.io docker-compose-v2 >/dev/null
  systemctl enable --now docker >/dev/null

  say "2/4. Скачиваю игру"
  if [ -d "$DIR/.git" ]; then
    git -C "$DIR" fetch -q --depth 1 origin "$BRANCH"; git -C "$DIR" checkout -q --detach FETCH_HEAD
  else git clone -q --depth 1 -b "$BRANCH" "$REPO" "$DIR"; fi
  cd "$DIR/coin-race"

  if [ ! -f .env ]; then
    say "3/4. Настройки"
    local domain token policy manager
    domain=$(ask "Адрес игры, например game.diautob2b.ru"); domain=${domain#http*://}; domain=${domain%%/*}
    [[ $domain =~ ^[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$ ]] || die "адрес должен быть вида game.diautob2b.ru"
    token=$(ask "Токен бота от @BotFather")
    [[ $token =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || die "токен выглядит как 123456:ABC-def"
    policy=$(ask "Ссылка на политику обработки данных (Enter, если пока нет)")
    manager=$(ask "Ссылка на менеджера, например https://t.me/имя (Enter, чтобы пропустить)")
    (umask 077; printf "%s='%s'\n" DOMAIN "$domain" PUBLIC_URL "https://$domain" BOT_TOKEN "$token" LEADS_CHAT_ID "" \
      POLICY_URL "$policy" MANAGER_URL "$manager" MAX_COINS 10000 COIN_RATE 1 > .env.new); mv .env.new .env
  else say "3/4. Настройки уже есть, оставляю прежние"; fi

  say "4/4. Запускаю"
  docker compose up -d --build --quiet-pull

  if ! curl -s -m 10 -o /dev/null https://api.telegram.org; then
    say "ВНИМАНИЕ: с этого сервера не открывается Telegram. Игра работает, лиды сохраняются, но в чат не придут. Нужен прокси (TELEGRAM_API в файле $DIR/coin-race/.env)."
  elif grep -q "^LEADS_CHAT_ID=''" .env; then
    say "Добавьте бота в чат для лидов и напишите в нём /id. Бот ответит числом."
    local chat; chat=$(ask "Вставьте это число (Enter, чтобы сделать позже)")
    if [[ $chat =~ ^-?[0-9]+$ ]]; then sed -i "s/^LEADS_CHAT_ID=.*/LEADS_CHAT_ID='$chat'/" .env; docker compose up -d
    elif [ -n "$chat" ]; then die "это не число. Запустите команду установки ещё раз"; fi
  fi
  local d; d=$(sed -n "s/^DOMAIN='\(.*\)'/\1/p" .env)
  say "Готово: https://$d"
  echo "Код для Tilda (блок T123):"
  echo "<script src=\"https://$d/widget.js\" data-delay=\"12\" async></script>"
}
main "$@"
