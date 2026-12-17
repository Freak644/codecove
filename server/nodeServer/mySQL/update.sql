-- Run against the existing application database. The npm runner selects mySQL_DB.
-- MySQL commits DDL separately. Run the backfill only after the tables are ready.
CREATE TABLE IF NOT EXISTS session_credentials (
    session_id CHAR(36) PRIMARY KEY,
    device_id CHAR(36) NOT NULL,
    refresh_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at BIGINT UNSIGNED NOT NULL,
    FOREIGN KEY (session_id) REFERENCES user_sessions(session_id) ON DELETE CASCADE,
    UNIQUE KEY uq_refresh_token_hash (refresh_token_hash),
    INDEX idx_session_expiry (expires_at),
    INDEX idx_device_id (device_id)
);

-- Earlier upgrades created session_credentials without these indexes.
SET @session_changes = CONCAT_WS(', ',
    IF(EXISTS(SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'session_credentials'
          AND column_name = 'refresh_token_hash' AND collation_name <> 'ascii_bin'),
        'MODIFY refresh_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL', NULL),
    IF(EXISTS(SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'session_credentials'
          AND index_name = 'uq_refresh_token_hash'), NULL, 'ADD UNIQUE KEY uq_refresh_token_hash (refresh_token_hash)'),
    IF(EXISTS(SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'session_credentials'
          AND index_name = 'idx_session_expiry'), NULL, 'ADD INDEX idx_session_expiry (expires_at)'),
    IF(EXISTS(SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'session_credentials'
          AND index_name = 'idx_device_id'), NULL, 'ADD INDEX idx_device_id (device_id)')
);
SET @session_sql = IF(@session_changes = '', 'DO 0', CONCAT('ALTER TABLE session_credentials ', @session_changes));
PREPARE session_update FROM @session_sql;
EXECUTE session_update;
DEALLOCATE PREPARE session_update;

-- Keep existing reports and the unique (user_id, post_id) constraint.
SET @report_changes = CONCAT_WS(', ',
    IF(EXISTS(SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'postReports' AND column_name = 'reason'),
        NULL, 'ADD COLUMN reason VARCHAR(32) NOT NULL DEFAULT ''other'''),
    IF(EXISTS(SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'postReports' AND column_name = 'details'),
        NULL, 'ADD COLUMN details VARCHAR(500) NOT NULL DEFAULT '''''),
    IF(EXISTS(SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'postReports' AND column_name = 'created_at'),
        NULL, 'ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP')
);
SET @report_sql = IF(@report_changes = '', 'DO 0', CONCAT('ALTER TABLE postReports ', @report_changes));
PREPARE report_update FROM @report_sql;
EXECUTE report_update;
DEALLOCATE PREPARE report_update;

CREATE TABLE IF NOT EXISTS projects (
    post_id CHAR(36) PRIMARY KEY,
    storage_id CHAR(21) NOT NULL UNIQUE,
    owner_id CHAR(36) NOT NULL,
    title VARCHAR(140) NOT NULL,
    summary TEXT NOT NULL,
    readme MEDIUMTEXT NOT NULL,
    licence VARCHAR(100) NOT NULL,
    github_repo VARCHAR(220),
    files JSON NOT NULL,
    has_thumbnail BOOLEAN NOT NULL DEFAULT 0,
    forked_from CHAR(36),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY one_fork_per_owner (forked_from, owner_id),
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
    FOREIGN KEY (forked_from) REFERENCES projects(post_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS project_contributors (
    post_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES projects(post_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS project_releases (
    post_id CHAR(36) PRIMARY KEY,
    asset JSON NOT NULL,
    FOREIGN KEY (post_id) REFERENCES projects(post_id) ON DELETE CASCADE
);

-- Populate legacy project posts without replacing existing files or releases.
START TRANSACTION;
INSERT INTO projects (post_id, storage_id, owner_id, title, summary, readme, licence, files, updated_at)
SELECT p.post_id, LEFT(SHA2(CONCAT('legacy-project-', p.post_id), 256), 21), p.user_id,
       LEFT(COALESCE(NULLIF(TRIM(SUBSTRING_INDEX(p.caption, CHAR(10), 1)), ''), 'Project'), 140),
       LEFT(COALESCE(p.caption, ''), 500), COALESCE(p.caption, ''), '', JSON_ARRAY(), p.created_at
FROM posts p LEFT JOIN projects pr ON pr.post_id = p.post_id
WHERE p.post_moment = 'project' AND pr.post_id IS NULL;

INSERT INTO project_contributors (post_id, user_id)
SELECT p.post_id, p.owner_id FROM projects p LEFT JOIN project_contributors c
    ON c.post_id = p.post_id AND c.user_id = p.owner_id
WHERE c.post_id IS NULL;
COMMIT;

-- Achievements v1
CREATE TABLE IF NOT EXISTS achievements (
  achievement_id CHAR(36) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  badge_url VARCHAR(256) NOT NULL,
  ach_mean TEXT NOT NULL,
  conditions JSON NOT NULL,
  difficulty ENUM('easy','medium','hard','legendary') NOT NULL,
  condition_version TINYINT DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);



CREATE TABLE IF NOT EXISTS user_achievements (
  user_achievement_id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  user_id CHAR(36) NOT NULL,
  achievement_id CHAR(36) NOT NULL,
  conditions JSON NOT NULL,
  achieved_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (achievement_id) REFERENCES achievements(achievement_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_user_achievement (user_id, achievement_id)
);

-- V1 milestones are permanent. Keep the credit when a post or comment is deleted.
CREATE TABLE IF NOT EXISTS achievement_solutions (
    user_id CHAR(36) NOT NULL,
    post_id CHAR(36) NOT NULL,
    credited_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS achievement_progress (
    user_id CHAR(36) PRIMARY KEY,
    solved INT UNSIGNED NOT NULL DEFAULT 0,
    launches INT UNSIGNED NOT NULL DEFAULT 0,
    lessons INT UNSIGNED NOT NULL DEFAULT 0,
    best_stars INT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

INSERT INTO achievements (achievement_id, code, badge_url, ach_mean, conditions, difficulty) VALUES
('v1-bug-slayer', 'bugSlayer', '/badges/bugSlayer.png', 'Have a solution accepted by the owner of a Bugs moment or project.', '{"solved":1}', 'easy'),
('v1-knowledge-monke', 'knowledgeMonke', '/badges/knowledgeMonke.png', 'Get solutions accepted on 100 different Bugs moments or projects.', '{"solved":100}', 'hard'),
('v1-heroic-heart', 'Heroic_heart', '/badges/Heroic_heart.png', 'Earn Knowledge Monke and reach 500 stars on a single project of your own.', '{"solved":100,"best_stars":500}', 'legendary'),
('v1-first-launch', 'firstLaunch', '/badges/firstLaunch.png', 'Publish your first original project. Forks do not count.', '{"launches":1}', 'easy'),
('v1-open-book', 'openBook', '/badges/openBook.png', 'Share five Today I Learned moments with the community.', '{"lessons":5}', 'medium'),
('v1-rising-star', 'risingStar', '/badges/risingStar.png', 'Reach 50 stars on one of your projects.', '{"best_stars":50}', 'medium')
AS seed ON DUPLICATE KEY UPDATE badge_url = seed.badge_url, ach_mean = seed.ach_mean,
    conditions = seed.conditions, difficulty = seed.difficulty;

-- Reconstruct credits from valid historical approvals, then merge high-water marks.
START TRANSACTION;
INSERT INTO achievement_solutions (user_id, post_id)
SELECT DISTINCT c.user_id, p.post_id FROM comments c JOIN posts p ON p.post_id = c.post_id
WHERE c.isAccepted = 1 AND c.isBlocked = 0 AND c.user_id <> p.user_id
    AND LOWER(p.post_moment) IN ('bugs','bug','project') AND p.status IN ('published','publiced')
ON DUPLICATE KEY UPDATE credited_at = achievement_solutions.credited_at;

INSERT INTO achievement_progress (user_id, solved, launches, lessons, best_stars)
SELECT owner, solutions, originals, tips, peak FROM (
    SELECT owner, SUM(solutions) solutions, SUM(originals) originals, SUM(tips) tips, MAX(peak) peak
    FROM (
        SELECT user_id owner, COUNT(*) solutions, 0 originals, 0 tips, 0 peak
        FROM achievement_solutions GROUP BY user_id
        UNION ALL
        SELECT p.user_id, 0, 0, COUNT(*), 0 FROM posts p
        WHERE p.post_moment = 'til' AND p.status IN ('published','publiced') GROUP BY p.user_id
        UNION ALL
        SELECT p.user_id, 0, pr.forked_from IS NULL, 0, COUNT(l.user_id)
        FROM projects pr JOIN posts p ON p.post_id = pr.post_id AND p.user_id = pr.owner_id
        LEFT JOIN likes l ON l.post_id = p.post_id
        WHERE p.post_moment = 'project' AND p.status IN ('published','publiced')
        GROUP BY p.user_id, p.post_id, pr.forked_from
    ) history GROUP BY owner
) progress
ON DUPLICATE KEY UPDATE solved = GREATEST(solved, solutions), launches = GREATEST(launches, originals),
    lessons = GREATEST(lessons, tips), best_stars = GREATEST(best_stars, peak);

INSERT INTO user_achievements (user_id, achievement_id, conditions, achieved_at)
SELECT p.user_id, a.achievement_id, a.conditions, CURRENT_TIMESTAMP
FROM achievement_progress p CROSS JOIN achievements a
WHERE a.achievement_id LIKE 'v1-%'
    AND p.solved >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.solved') AS UNSIGNED), 0)
    AND p.launches >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.launches') AS UNSIGNED), 0)
    AND p.lessons >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.lessons') AS UNSIGNED), 0)
    AND p.best_stars >= COALESCE(CAST(JSON_EXTRACT(a.conditions,'$.best_stars') AS UNSIGNED), 0)
ON DUPLICATE KEY UPDATE achieved_at = COALESCE(user_achievements.achieved_at, CURRENT_TIMESTAMP);
COMMIT;

-- Private follow requests. Only pending requests live here. A new request gets a
-- new ID so a delayed decision cannot approve a replacement after cancellation.
CREATE TABLE IF NOT EXISTS follow_requests (
    request_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    requester_id CHAR(36) NOT NULL,
    owner_id CHAR(36) NOT NULL,
    source_post_id CHAR(36),
    source_moment VARCHAR(100),
    source_surface VARCHAR(16) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_follow_request (requester_id, owner_id),
    INDEX idx_follow_inbox (owner_id, request_id),
    FOREIGN KEY (requester_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CHECK (requester_id <> owner_id)
);
