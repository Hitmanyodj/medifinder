CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, area TEXT NOT NULL, city TEXT NOT NULL,
  state TEXT NOT NULL, pincode TEXT NOT NULL, phone TEXT,
  lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL,
  opens INTEGER NOT NULL, closes INTEGER NOT NULL,          -- minutes after midnight
  auto_accept BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS medicines (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, generic_name TEXT NOT NULL, dosage_form TEXT NOT NULL,
  strength TEXT, category TEXT, prescription_type TEXT NOT NULL CHECK (prescription_type IN ('OTC','Prescription'))
);
CREATE TABLE IF NOT EXISTS inventory (
  store_id INTEGER NOT NULL REFERENCES stores(id), medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0), stock INTEGER NOT NULL CHECK (stock >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (store_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE, phone TEXT, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','pharmacy')), store_id INTEGER REFERENCES stores(id),
  notifications_on BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS reservations (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), store_id INTEGER NOT NULL REFERENCES stores(id),
  status TEXT NOT NULL CHECK (status IN ('Pending','Confirmed','Ready','Completed','Rejected','Cancelled','Expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS reservation_items (
  reservation_id INTEGER NOT NULL REFERENCES reservations(id), medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0), price NUMERIC(10,2) NOT NULL,
  PRIMARY KEY (reservation_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS search_log (
  id SERIAL PRIMARY KEY, medicine_id INTEGER NOT NULL REFERENCES medicines(id), searched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS saved_medicines (
  user_id INTEGER NOT NULL REFERENCES users(id), medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  PRIMARY KEY (user_id, medicine_id)
);
CREATE TABLE IF NOT EXISTS stock_alerts (
  user_id INTEGER NOT NULL REFERENCES users(id), medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  store_id INTEGER NOT NULL REFERENCES stores(id), PRIMARY KEY (user_id, medicine_id, store_id)
);
