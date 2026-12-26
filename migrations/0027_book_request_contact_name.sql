-- Nombre del cliente para responder solicitudes hechas desde la web.
-- Se guarda junto al contacto privado, nunca en book_requests ni en analítica.
ALTER TABLE book_request_contacts ADD COLUMN contact_name TEXT;
