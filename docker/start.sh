#!/bin/sh
# Starts the game as an ordinary user, after making sure that user can write in the data folder. A folder that Docker made, or
# one on a home server, often belongs to somebody else. PUID and PGID choose the user, as in many other containers.
set -e
if [ "$(id -u)" = 0 ]; then
  user="${PUID:-1000}" group="${PGID:-1000}"
  # Only what the game made itself, in case the folder holds anything else. When this isn't allowed, the game says what to do.
  for kept in "$DATA_DIR" "$DATA_DIR/.env" "$DATA_DIR/data"; do
    if [ -e "$kept" ] && [ "$(stat -c %u:%g "$kept")" != "$user:$group" ]; then
      if [ "$kept" = "$DATA_DIR" ]; then chown "$user:$group" "$kept" || true; else chown -R "$user:$group" "$kept" || true; fi
    fi
  done
  exec setpriv --reuid="$user" --regid="$group" --clear-groups "$@"
fi
exec "$@"
