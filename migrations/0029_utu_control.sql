-- Control de adjudicaciones estatales (/panel/utu).
--
-- utu_adjudicaciones: un documento JSON por adjudicación. `version` sube en
-- cada guardado y es el control de concurrencia: si dos personas guardan a la
-- vez, la segunda recibe la versión nueva y reaplica su cambio encima.
CREATE TABLE IF NOT EXISTS utu_adjudicaciones (
  id          TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL,
  doc         TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL
);

-- Historial: quién cambió qué y cuándo, con el documento como estaba ANTES.
-- Es la copia de seguridad y lo que permite deshacer.
CREATE TABLE IF NOT EXISTS utu_historial (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  adj_id      TEXT NOT NULL,
  version     INTEGER NOT NULL,
  quien       TEXT NOT NULL,
  cuando      TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  doc_antes   TEXT
);
CREATE INDEX IF NOT EXISTS idx_utu_historial_adj ON utu_historial (adj_id, id);

-- Comprobantes adjuntos (fotos y PDF), como máximo 1,5 MB cada uno.
CREATE TABLE IF NOT EXISTS utu_adjuntos (
  id          TEXT PRIMARY KEY,
  adj_id      TEXT NOT NULL,
  titulo_id   TEXT,
  nombre      TEXT NOT NULL,
  tipo        TEXT NOT NULL,
  tamano      INTEGER NOT NULL,
  datos       BLOB NOT NULL,
  quien       TEXT NOT NULL,
  cuando      TEXT NOT NULL
);
