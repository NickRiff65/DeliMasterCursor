# pg_dump 18, la misma versión mayor que PostgreSQL 18.7 de Railway
FROM postgres:18-alpine
COPY respaldar.sh ciclo.sh /
RUN chmod +x /respaldar.sh /ciclo.sh
ENTRYPOINT ["/ciclo.sh"]
