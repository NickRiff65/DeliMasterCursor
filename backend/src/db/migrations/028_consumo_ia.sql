-- =====================================================================
-- DeliMaster · Migración 028 · Consumo de la IA de visión (SPEC-IA-01)
-- =====================================================================

-- Un registro por análisis de fotos que llega a la IA. No guarda las fotos ni la respuesta:
-- solo quién lo pidió, qué modelo respondió, cuántos tokens usó y cuánto costó.
CREATE TABLE IF NOT EXISTS consumo_ia (
  id              BIGSERIAL PRIMARY KEY,
  usuario_id      UUID REFERENCES usuarios(id) ON DELETE SET NULL,
  modelo          TEXT NOT NULL,
  fotos           SMALLINT NOT NULL CHECK (fotos BETWEEN 1 AND 3),
  tokens_entrada  INTEGER NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
  tokens_salida   INTEGER NOT NULL DEFAULT 0 CHECK (tokens_salida >= 0),
  costo_usd       NUMERIC(12, 6) NOT NULL DEFAULT 0 CHECK (costo_usd >= 0),
  exito           BOOLEAN NOT NULL,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS consumo_ia_creado_idx ON consumo_ia (creado_en);
CREATE INDEX IF NOT EXISTS consumo_ia_usuario_idx ON consumo_ia (usuario_id, creado_en);
