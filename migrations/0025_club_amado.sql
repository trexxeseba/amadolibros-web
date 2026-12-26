-- CLUB-AMADO-1: club de fidelidad con amaditos (1 amadito = $1).
--
-- Reglas decididas por Seba el 2/12/2026:
--   - Cada compra suma 3 % la primera vez y 5 % desde la segunda.
--   - 100 de bienvenida al entrar al club (también los clientes de antes) y
--     100 por cumpleaños. Todo vence a los 12 meses.
--   - Cuentan las compras de la web y las de WhatsApp (planilla de Gaby).
--     Mercado Libre queda afuera.
--   - Se usan en la web y por WhatsApp. No se juntan con un premio de la Rueda;
--     sí con el 12 % por transferencia.
--
-- Nada de esto toca la compra como invitado: un pedido sin amaditos se crea y
-- se cobra exactamente igual que antes.

-- Una persona del club. Puede tener celular, correo o los dos (club_llaves).
-- fusionado_en: cuando dos fichas resultan ser la misma persona, la vieja
-- apunta a la que queda y sus movimientos se pasan a esa.
CREATE TABLE IF NOT EXISTS club_miembros (
  id            TEXT PRIMARY KEY,
  nombre        TEXT,
  cumple        TEXT CHECK (cumple IS NULL OR cumple GLOB '[0-1][0-9]-[0-3][0-9]'),
  creado_at     TEXT NOT NULL,
  origen        TEXT NOT NULL CHECK (origen IN ('web','whatsapp','registro','planilla','panel')),
  fusionado_en  TEXT
);

-- Cómo se reconoce a cada persona. Un celular o un correo pertenece a una
-- sola ficha. verificada_at: la persona demostró que es suyo (abrió un enlace
-- que le llegó a ese correo o a ese WhatsApp, o entró con Google).
CREATE TABLE IF NOT EXISTS club_llaves (
  tipo          TEXT NOT NULL CHECK (tipo IN ('tel','email')),
  valor         TEXT NOT NULL CHECK (length(trim(valor)) > 0),
  miembro_id    TEXT NOT NULL REFERENCES club_miembros(id),
  verificada_at TEXT,
  creado_at     TEXT NOT NULL,
  PRIMARY KEY (tipo, valor)
);
CREATE INDEX IF NOT EXISTS idx_club_llaves_miembro ON club_llaves (miembro_id);

-- Libro mayor de amaditos. El id es la clave de idempotencia: acreditar dos
-- veces la misma compra choca con la PRIMARY KEY y no suma de nuevo.
--   compra/bienvenida/cumple/ajuste: monto positivo, vence a los 12 meses.
--   uso: monto negativo. Con order_id (web) cuenta mientras el pedido esté
--        pagado o abierto sin vencer; sin order_id (WhatsApp) cuenta siempre.
CREATE TABLE IF NOT EXISTS club_movimientos (
  id          TEXT PRIMARY KEY,
  miembro_id  TEXT NOT NULL REFERENCES club_miembros(id),
  tipo        TEXT NOT NULL CHECK (tipo IN ('compra','bienvenida','cumple','uso','ajuste')),
  monto       INTEGER NOT NULL CHECK (monto <> 0),
  base_uyu    INTEGER,
  canal       TEXT NOT NULL CHECK (canal IN ('web','whatsapp','club')),
  order_id    TEXT,
  detalle     TEXT,
  fecha       TEXT NOT NULL,
  vence_at    TEXT,
  creado_por  TEXT,
  creado_at   TEXT NOT NULL,
  CHECK ((tipo = 'uso' AND monto < 0 AND vence_at IS NULL) OR (tipo <> 'uso' AND monto > 0 AND vence_at IS NOT NULL) OR tipo = 'ajuste')
);
CREATE INDEX IF NOT EXISTS idx_club_mov_miembro ON club_movimientos (miembro_id, fecha);
CREATE INDEX IF NOT EXISTS idx_club_mov_order ON club_movimientos (order_id);

-- Sesión de "Mi cuenta" abierta con un enlace (mail o WhatsApp). Igual que la
-- cuenta de Google: sólo se guarda el SHA-256 del secreto de la cookie.
CREATE TABLE IF NOT EXISTS club_sesiones (
  session_hash TEXT PRIMARY KEY,
  miembro_id   TEXT NOT NULL REFERENCES club_miembros(id),
  via          TEXT NOT NULL CHECK (via IN ('mail','whatsapp')),
  creado_at    TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_club_sesiones_miembro ON club_sesiones (miembro_id);

-- Enlaces de un solo uso: el que pide el cliente por mail y el que Gaby
-- manda por WhatsApp desde el panel. valor = correo o celular normalizado.
CREATE TABLE IF NOT EXISTS club_enlaces (
  token_hash  TEXT PRIMARY KEY,
  tipo        TEXT NOT NULL CHECK (tipo IN ('mail','whatsapp')),
  valor       TEXT NOT NULL,
  ip_hash     TEXT,
  creado_por  TEXT,
  creado_at   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_club_enlaces_valor ON club_enlaces (valor, creado_at);
CREATE INDEX IF NOT EXISTS idx_club_enlaces_ip ON club_enlaces (ip_hash, creado_at);

-- Filas de la planilla que la corrida nocturna no acreditó sola (parecen
-- repetidas, celular raro, monto ilegible). Gaby las ve en el panel.
CREATE TABLE IF NOT EXISTS club_revision (
  id          TEXT PRIMARY KEY,
  hoja        TEXT NOT NULL,
  fila        INTEGER NOT NULL,
  titulo      TEXT,
  fecha       TEXT,
  monto_uyu   INTEGER,
  telefono    TEXT,
  motivo      TEXT NOT NULL,
  creado_at   TEXT NOT NULL,
  resuelto_at TEXT,
  resolucion  TEXT CHECK (resolucion IS NULL OR resolucion IN ('acreditada','descartada'))
);

-- Amaditos usados al pagar en la web. products_total_uyu ya los descuenta,
-- igual que el premio de la Rueda: payable = productos − retiro + envío.
ALTER TABLE orders ADD COLUMN club_miembro_id TEXT;
ALTER TABLE orders ADD COLUMN club_amaditos_uyu INTEGER NOT NULL DEFAULT 0 CHECK (club_amaditos_uyu >= 0);
