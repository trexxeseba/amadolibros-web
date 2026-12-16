-- Búsquedas de la web: aviso de stock y opciones encontradas afuera.
--
-- stock_notified_at: cuándo se le avisó al cliente que el libro que pidió
-- entró en stock (lo marca el equipo desde /panel/busquedas).
ALTER TABLE book_requests ADD COLUMN stock_notified_at TEXT;

-- Lo que encontró el buscador automático (scripts/ops/buscador-exterior.mjs)
-- para cada pedido. options_json guarda la fuente y el precio de origen: eso
-- lo ve el equipo en el panel y nunca se muestra en /opciones/<token>.
CREATE TABLE IF NOT EXISTS book_request_scouts (
  request_id      TEXT PRIMARY KEY REFERENCES book_requests(id) ON DELETE CASCADE,
  token           TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL CHECK (status IN ('found','not_found','error')),
  identified_json TEXT,
  options_json    TEXT,
  model           TEXT,
  created_at      TEXT NOT NULL,
  sent_at         TEXT
);
