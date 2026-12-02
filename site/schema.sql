CREATE TABLE IF NOT EXISTS orders(order_group TEXT PRIMARY KEY, sid TEXT, email TEXT, bump INTEGER DEFAULT 0, upsell INTEGER DEFAULT 0, downsell INTEGER DEFAULT 0, base_paid INTEGER DEFAULT 0, email_sent INTEGER DEFAULT 0, refunded INTEGER DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS events(event_id TEXT PRIMARY KEY, created_at TEXT);
CREATE TABLE IF NOT EXISTS files(name TEXT PRIMARY KEY, data BLOB);
CREATE TABLE IF NOT EXISTS services(sid TEXT PRIMARY KEY, offer TEXT, email TEXT, paid INTEGER DEFAULT 0, subscription TEXT, preferred_times TEXT, notes TEXT, intake_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS guide(sid TEXT PRIMARY KEY, intake TEXT, transcript TEXT DEFAULT '[]', plan TEXT, alert_sent INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS leads(email TEXT PRIMARY KEY, token TEXT UNIQUE, status TEXT DEFAULT 'pending', source TEXT, consent_text TEXT, contact_id TEXT, created_at TEXT, confirmed_at TEXT, unsubscribed_at TEXT, last_sent_at TEXT);
-- Security pass 2026-12-02: atomic one-click offer claim (apply once: ALTER TABLE orders ADD COLUMN offer_claim TEXT;)
-- Fresh installs: add offer_claim TEXT to the orders table above.
