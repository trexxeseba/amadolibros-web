-- CLUB-AMADO-2: compras de antes del club, sólo para el nivel.
-- Seba decidió (2/12/2026) que el nivel Coleccionista cuente lo comprado en
-- los últimos 12 meses aunque sea de antes del club. Estas filas NO dan
-- amaditos: sólo suman al total de compras de 12 meses, y salen solas de la
-- cuenta cuando pasan los 12 meses.
CREATE TABLE IF NOT EXISTS club_historial (
  id          TEXT PRIMARY KEY,
  miembro_id  TEXT NOT NULL REFERENCES club_miembros(id),
  fecha       TEXT NOT NULL,
  monto_uyu   INTEGER NOT NULL CHECK (monto_uyu > 0),
  canal       TEXT NOT NULL CHECK (canal IN ('web','whatsapp')),
  creado_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_club_historial_miembro ON club_historial (miembro_id, fecha);
