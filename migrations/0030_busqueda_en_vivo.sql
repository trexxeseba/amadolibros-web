-- Búsqueda en vivo de ejemplares en el exterior: cuando el cliente deja su
-- contacto en la búsqueda sin resultados, la página arranca la búsqueda con
-- Claude y le muestra lo que encuentra. Esta tabla es el candado: una sola
-- búsqueda en vivo por pedido, y el buscador de cada 20 minutos no repite un
-- pedido que se está buscando en vivo.
CREATE TABLE IF NOT EXISTS book_request_live (
  request_id TEXT PRIMARY KEY REFERENCES book_requests(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_book_request_live_started ON book_request_live(started_at);
