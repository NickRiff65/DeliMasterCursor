#!/bin/sh
# Ejecuta el respaldo al iniciar y luego todos los días a las 07:00 UTC (04:00 en Chile, horario de verano).
# Railway ya no lee railway.json (cronSchedule), así que el propio servicio lleva la hora.
set -u
HORA_UTC=7
while true; do
  /respaldar.sh || echo "ERROR: el respaldo falló $(date -u)"
  seg=$(( $(date -u +%s) % 86400 ))
  espera=$(( (HORA_UTC * 3600 - seg + 86400) % 86400 ))
  [ "$espera" -lt 60 ] && espera=$(( espera + 86400 ))
  echo "Próximo respaldo en $(( espera / 3600 )) h $(( espera % 3600 / 60 )) min"
  sleep "$espera"
done
