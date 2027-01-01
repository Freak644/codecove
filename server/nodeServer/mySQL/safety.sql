-- Run in the application database after notifications.sql
CREATE TABLE IF NOT EXISTS account_effects (
 action_id CHAR(36) PRIMARY KEY,
 subject CHAR(36), target VARCHAR(96) NOT NULL, scope VARCHAR(24) NOT NULL,
 effect VARCHAR(24) NOT NULL, source_order BIGINT NOT NULL,
 version INT NOT NULL, active BOOLEAN NOT NULL, accepted BOOLEAN NOT NULL,
 ends DATETIME(3), previous VARCHAR(16),
 INDEX account_policy(subject,effect,active,ends),
 INDEX content_policy(target,effect,active,scope),
 INDEX service_policy(scope,effect,source_order)
);
CREATE TABLE IF NOT EXISTS account_updates (
 event_id CHAR(36) PRIMARY KEY, action_id CHAR(36) NOT NULL,
 version INT NOT NULL, UNIQUE(action_id,version)
);
ALTER TABLE notification_jobs MODIFY kind ENUM('Like','Comment','Follow','Mention','Account') NOT NULL;
