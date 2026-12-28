-- Select the application schema first. Safe to reapply on MySQL 8.
CREATE TABLE IF NOT EXISTS notification (
  notification_id BIGINT PRIMARY KEY AUTO_INCREMENT,
  recipient_id CHAR(36) NOT NULL,
  actor_id CHAR(36),
  type VARCHAR(50) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  entity_type VARCHAR(30) NOT NULL,
  is_read BOOLEAN DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  window_hour BIGINT UNSIGNED NULL,
  activity_count BIGINT UNSIGNED NOT NULL DEFAULT 1,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  push_due DATETIME(3) NULL,
  last_push DATETIME(3) NULL,
  UNIQUE KEY notification_window (recipient_id, type, entity_id, window_hour),
  INDEX notification_recent (recipient_id, revision DESC),
  INDEX notification_kind (recipient_id, type, revision DESC),
  INDEX notification_push (push_due),
  INDEX idx_notification_feed (recipient_id, is_read, created_at DESC),
  FOREIGN KEY (recipient_id) REFERENCES users(user_id),
  FOREIGN KEY (actor_id) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS notification_jobs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  kind ENUM('Like','Comment','Follow','Mention') NOT NULL,
  actor_id CHAR(36) NOT NULL,
  recipient_id CHAR(36) NOT NULL,
  entity_id CHAR(36) NOT NULL,
  window_hour BIGINT UNSIGNED NOT NULL,
  stage ENUM('pending','email','done') NOT NULL DEFAULT 'pending',
  UNIQUE KEY notification_once (recipient_id, kind, entity_id, window_hour, actor_id),
  INDEX notification_work (stage, id),
  INDEX notification_cleanup (stage, window_hour)
);

SET @notification_ddl = IF(EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='notification' AND COLUMN_NAME='window_hour'
), 'SELECT 1', 'ALTER TABLE notification
  ADD COLUMN window_hour BIGINT UNSIGNED NULL,
  ADD COLUMN activity_count BIGINT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN push_due DATETIME(3) NULL,
  ADD COLUMN last_push DATETIME(3) NULL,
  ADD UNIQUE KEY notification_window (recipient_id, type, entity_id, window_hour),
  ADD INDEX notification_recent (recipient_id, revision DESC),
  ADD INDEX notification_kind (recipient_id, type, revision DESC),
  ADD INDEX notification_push (push_due)');
PREPARE notification_statement FROM @notification_ddl;
EXECUTE notification_statement;
DEALLOCATE PREPARE notification_statement;

SET @notification_ddl = IF(EXISTS (
  SELECT 1 FROM information_schema.statistics
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comments' AND INDEX_NAME='idx_comment_actor'
), 'SELECT 1', 'CREATE INDEX idx_comment_actor ON comments (post_id,user_id,isBlocked)');
PREPARE notification_statement FROM @notification_ddl;
EXECUTE notification_statement;
DEALLOCATE PREPARE notification_statement;

