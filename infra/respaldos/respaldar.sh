#!/bin/sh
# Respaldo diario de la base del piloto (A-2). Lo ejecuta Railway como tarea programada (cron) en el plan Hobby.
# Guarda la copia en el disco del servicio (/respaldos), verifica que se pueda leer y conserva las 7 más recientes.
set -eu
DIR=/respaldos
mkdir -p "$DIR"
ARCHIVO="$DIR/delimaster_$(date -u +%Y-%m-%d_%H%M).dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$ARCHIVO.tmp"
pg_restore --list "$ARCHIVO.tmp" > /dev/null
mv "$ARCHIVO.tmp" "$ARCHIVO"
ls -1t "$DIR"/delimaster_*.dump | tail -n +8 | xargs -r rm -f
echo "Respaldo correcto: $(basename "$ARCHIVO") ($(du -h "$ARCHIVO" | cut -f1)). Copias guardadas:"
ls -lh "$DIR"/delimaster_*.dump
