-- AVISO-AGOTADOS-BAJA: enlace de baja con token y tope de pedidos por conexión.
--
-- Este archivo está estacionado fuera de migrations/ a propósito: el deploy de
-- producción aplica solo todo lo que haya en migrations/. Para encender la
-- función se copia tal cual a migrations/0031_stock_waitlist_baja.sql (o el
-- número libre siguiente) y recién después se prenden las banderas.
-- No referencia orders, order_items ni order_events.

-- Token aleatorio de baja. Queda NULL en las filas anteriores: el notificador
-- lo completa al momento de mandar el aviso.
ALTER TABLE stock_waitlist ADD COLUMN unsubscribe_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_waitlist_unsubscribe_token
  ON stock_waitlist (unsubscribe_token)
  WHERE unsubscribe_token IS NOT NULL;

-- Contador diario por conexión. `quien` es una firma del día y la IP: no
-- permite volver a la IP y cambia cada día. Se borra sola a los pocos días.
CREATE TABLE IF NOT EXISTS stock_waitlist_rate (
  quien TEXT NOT NULL,
  dia   TEXT NOT NULL,
  n     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (quien, dia)
);
