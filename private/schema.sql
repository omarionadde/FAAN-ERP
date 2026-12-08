SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  document_phone VARCHAR(35) NOT NULL,
  address VARCHAR(220) NOT NULL DEFAULT '',
  email VARCHAR(120) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO settings (id,name,document_phone) VALUES (1,'FAAN Logistics','610822205 / 610822202');

CREATE TABLE IF NOT EXISTS staff (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  role ENUM('admin','sales','accountant','viewer') NOT NULL,
  active TINYINT NOT NULL DEFAULT 1,
  is_owner TINYINT NOT NULL DEFAULT 0,
  credential_version INT UNSIGNED NOT NULL DEFAULT 1,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_limits (
  claim VARBINARY(80) PRIMARY KEY,
  hits INT UNSIGNED NOT NULL,
  resets_at BIGINT UNSIGNED NOT NULL,
  INDEX (resets_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id BIGINT UNSIGNED NOT NULL,
  member_id BIGINT UNSIGNED NOT NULL,
  role VARCHAR(20) NOT NULL,
  active TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(35) NOT NULL DEFAULT '',
  address VARCHAR(220) NOT NULL DEFAULT '',
  UNIQUE KEY customer_identity (name,phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS catalog (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  kind ENUM('product','service') NOT NULL,
  unit ENUM('kg','piece','service') NOT NULL,
  UNIQUE KEY catalog_identity (name,kind,unit)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(80) NOT NULL UNIQUE,
  customer VARCHAR(120) NOT NULL,
  phone VARCHAR(35) NOT NULL DEFAULT '',
  customer_id BIGINT UNSIGNED,
  issue_date DATE NOT NULL,
  due_on DATE,
  notes VARCHAR(1000) NOT NULL DEFAULT '',
  seller_name VARCHAR(120) NOT NULL,
  seller_phone VARCHAR(35) NOT NULL DEFAULT '',
  seller_address VARCHAR(220) NOT NULL DEFAULT '',
  seller_email VARCHAR(120) NOT NULL DEFAULT '',
  discount_cents BIGINT UNSIGNED NOT NULL DEFAULT 0,
  discount_basis_points SMALLINT UNSIGNED DEFAULT NULL,
  total_cents BIGINT NOT NULL,
  paid_cents BIGINT NOT NULL DEFAULT 0,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  voided_at DATETIME,
  void_reason VARCHAR(500),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  INDEX invoice_date (issue_date,voided_at),
  INDEX invoice_customer (customer_id,issue_date),
  INDEX invoice_due (due_on),
  CHECK (paid_cents BETWEEN 0 AND total_cents)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice_lines (
  invoice_id BIGINT UNSIGNED NOT NULL,
  position INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind ENUM('product','service') NOT NULL,
  unit ENUM('kg','piece','service','flat') NOT NULL,
  quantity_milli BIGINT NOT NULL,
  price_cents BIGINT NOT NULL,
  total_cents BIGINT NOT NULL,
  cost_cents BIGINT,
  cost_source ENUM('manual','stock'),
  PRIMARY KEY (invoice_id,position),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(80) NOT NULL UNIQUE,
  invoice_id BIGINT UNSIGNED NOT NULL,
  amount_cents BIGINT NOT NULL,
  method ENUM('cash','mobile','bank','other') NOT NULL,
  paid_on DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  INDEX payments_date (paid_on,invoice_id),
  CHECK (amount_cents > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS invoice_changes (
  request_id VARCHAR(80) PRIMARY KEY,
  invoice_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('edit','void') NOT NULL,
  revision INT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL DEFAULT '',
  snapshot LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_items (
  catalog_id BIGINT UNSIGNED PRIMARY KEY,
  quantity_milli BIGINT NOT NULL DEFAULT 0,
  value_cents BIGINT NOT NULL DEFAULT 0,
  FOREIGN KEY (catalog_id) REFERENCES catalog(id),
  CHECK (quantity_milli BETWEEN 0 AND 999999999),
  CHECK (value_cents BETWEEN 0 AND 1000000000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  catalog_id BIGINT UNSIGNED NOT NULL,
  request_id VARCHAR(100) NOT NULL UNIQUE,
  movement ENUM('purchase','waste','sale') NOT NULL,
  quantity_milli BIGINT NOT NULL,
  cost_cents BIGINT NOT NULL,
  occurred_on DATE NOT NULL,
  invoice_id BIGINT UNSIGNED,
  note VARCHAR(250) NOT NULL DEFAULT '',
  actor VARCHAR(100) NOT NULL,
  reverses_movement_id BIGINT UNSIGNED UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (catalog_id) REFERENCES stock_items(catalog_id),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  FOREIGN KEY (reverses_movement_id) REFERENCES stock_movements(id),
  INDEX movement_invoice (invoice_id,movement),
  INDEX movement_date (occurred_on,movement)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(250) NOT NULL,
  category ENUM('transport','wages','packaging','rent','utilities','other') NOT NULL,
  amount_cents BIGINT NOT NULL,
  occurred_on DATE NOT NULL,
  actor VARCHAR(100) NOT NULL,
  voided_at DATETIME,
  void_reason VARCHAR(250),
  voided_by VARCHAR(100),
  INDEX expense_date (occurred_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deliveries (
  invoice_id BIGINT UNSIGNED PRIMARY KEY,
  origin VARCHAR(250) NOT NULL DEFAULT '',
  destination VARCHAR(250) NOT NULL,
  driver VARCHAR(120) NOT NULL DEFAULT '',
  scheduled_on DATE,
  status ENUM('pending','in_transit','delivered','cancelled') NOT NULL,
  receiver VARCHAR(120) NOT NULL DEFAULT '',
  notes VARCHAR(600) NOT NULL DEFAULT '',
  completed_at DATETIME,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  actor VARCHAR(100) NOT NULL,
  FOREIGN KEY (invoice_id) REFERENCES invoices(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
