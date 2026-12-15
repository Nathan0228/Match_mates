CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(32) PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  nickname VARCHAR(24) NOT NULL,
  gender VARCHAR(8) NOT NULL DEFAULT '',
  seeking VARCHAR(8) NOT NULL DEFAULT '',
  major VARCHAR(60) NOT NULL DEFAULT '',
  campus VARCHAR(40) NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  hobbies JSON NOT NULL DEFAULT '[]',
  media_shelf JSON NOT NULL DEFAULT '{}',
  match_preferences JSON NOT NULL DEFAULT '{}',
  email_verified TINYINT NOT NULL DEFAULT 0,
  paid TINYINT NOT NULL DEFAULT 0,
  card_status VARCHAR(16) NOT NULL DEFAULT 'none',
  card_path TEXT NOT NULL DEFAULT '',
  card_submitted_at BIGINT NOT NULL DEFAULT 0,
  avatar_path TEXT NOT NULL DEFAULT '',
  matching_enabled TINYINT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  suspended_at BIGINT NOT NULL DEFAULT 0,
  suspension_reason TEXT NOT NULL DEFAULT '',
  suspended_by VARCHAR(32) NOT NULL DEFAULT '',
  INDEX users_matching(gender,seeking,email_verified,paid,card_status,matching_enabled,suspended_at),
  INDEX users_admin_recent(created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS email_codes (
  user_id VARCHAR(32) PRIMARY KEY, code_hash CHAR(64) NOT NULL, expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS password_reset_codes (
  user_id VARCHAR(32) PRIMARY KEY, code_hash CHAR(64) NOT NULL, expires_at BIGINT NOT NULL,
  requested_at BIGINT NOT NULL, attempts INT NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY, user_id VARCHAR(32) NOT NULL, expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS likes (
  from_id VARCHAR(32) NOT NULL, to_id VARCHAR(32) NOT NULL, created_at BIGINT NOT NULL,
  PRIMARY KEY(from_id,to_id), INDEX likes_recent(created_at),
  FOREIGN KEY (from_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (to_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS review_events (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(32) NOT NULL, reviewer_id VARCHAR(32) NOT NULL,
  decision VARCHAR(16) NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL,
  INDEX review_events_recent(created_at,id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS site_info (
  id TINYINT PRIMARY KEY CHECK(id=1), introduction TEXT NOT NULL DEFAULT '',
  notice TEXT NOT NULL DEFAULT '', contact VARCHAR(254) NOT NULL DEFAULT '',
  revision BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
INSERT INTO site_info(id) VALUES(1) ON DUPLICATE KEY UPDATE id=1;

CREATE TABLE IF NOT EXISTS user_admin_events (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(32) NOT NULL, admin_id VARCHAR(32) NOT NULL,
  action VARCHAR(16) NOT NULL CHECK(action IN ('suspended','restored')),
  reason TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL,
  INDEX user_admin_events_user(user_id,created_at,id),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (admin_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS promo_codes (
  id VARCHAR(32) PRIMARY KEY, code_hash CHAR(64) NOT NULL UNIQUE, code_tail VARCHAR(8) NOT NULL,
  code_ciphertext TEXT NOT NULL DEFAULT '', kind VARCHAR(16) NOT NULL CHECK(kind IN ('exchange','discount')),
  pay_percent INT NOT NULL DEFAULT 100, max_uses INT NOT NULL DEFAULT 0, used_count INT NOT NULL DEFAULT 0,
  valid_from BIGINT NOT NULL, valid_until BIGINT NOT NULL, active TINYINT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL, created_by VARCHAR(32) NOT NULL,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS payment_qr (
  channel VARCHAR(16) PRIMARY KEY CHECK(channel IN ('wechat','alipay')),
  image_path TEXT NOT NULL, payee_name TEXT NOT NULL DEFAULT '', version VARCHAR(64) NOT NULL DEFAULT '',
  active TINYINT NOT NULL DEFAULT 1, updated_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS payment_orders (
  id VARCHAR(32) PRIMARY KEY, user_id VARCHAR(32) NOT NULL,
  channel VARCHAR(16) NOT NULL CHECK(channel IN ('wechat','alipay')),
  payee_name TEXT NOT NULL DEFAULT '', qr_version VARCHAR(64) NOT NULL DEFAULT '',
  original_cents INT NOT NULL, discount_cents INT NOT NULL, payable_cents INT NOT NULL,
  promo_code_id VARCHAR(32), code_tail VARCHAR(8) NOT NULL DEFAULT '', status VARCHAR(24) NOT NULL,
  transaction_ref VARCHAR(64) NOT NULL DEFAULT '', review_note TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL, submitted_at BIGINT NOT NULL DEFAULT 0,
  reviewed_at BIGINT NOT NULL DEFAULT 0, reviewer_id VARCHAR(32),
  open_user VARCHAR(32) AS (CASE WHEN status IN ('awaiting_payment','submitted','rejected') THEN user_id END) PERSISTENT,
  approved_receipt VARCHAR(64) AS (CASE WHEN status='approved' AND transaction_ref<>'' THEN transaction_ref END) PERSISTENT,
  UNIQUE KEY payment_open_order(open_user),
  UNIQUE KEY payment_approved_receipt(channel,approved_receipt),
  INDEX payment_submitted(status,submitted_at), INDEX payment_user(user_id,created_at,id),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (reviewer_id) REFERENCES users(id),
  FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS promo_uses (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, code_id VARCHAR(32) NOT NULL,
  user_id VARCHAR(32) NOT NULL, order_id VARCHAR(32), kind VARCHAR(16) NOT NULL,
  original_cents INT NOT NULL, deducted_cents INT NOT NULL, payable_cents INT NOT NULL, created_at BIGINT NOT NULL,
  UNIQUE(code_id,user_id), FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (code_id) REFERENCES promo_codes(id), FOREIGN KEY (order_id) REFERENCES payment_orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS payment_events (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, order_id VARCHAR(32) NOT NULL, actor_id VARCHAR(32) NOT NULL,
  event VARCHAR(32) NOT NULL, transaction_ref VARCHAR(64) NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES payment_orders(id), FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, user_id VARCHAR(32) NOT NULL,
  kind VARCHAR(64) NOT NULL, entity_id VARCHAR(64) NOT NULL, title TEXT NOT NULL,
  body TEXT NOT NULL, target VARCHAR(64) NOT NULL, created_at BIGINT NOT NULL,
  read_at BIGINT NOT NULL DEFAULT 0, UNIQUE(user_id,kind,entity_id),
  INDEX notifications_user_recent(user_id,created_at,id), INDEX notifications_user_unread(user_id,read_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS announcements (
  id BIGINT PRIMARY KEY AUTO_INCREMENT, admin_id VARCHAR(32) NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, recipient_count INT NOT NULL DEFAULT 0, created_at BIGINT NOT NULL,
  INDEX announcements_recent(created_at,id), FOREIGN KEY (admin_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
