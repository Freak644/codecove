-- Fresh installations only. Existing databases use update.sql.
CREATE DATABASE `echonexy_db`;
USE `echonexy_db`;


/*
===================================
  🧑‍💻Create the users table if not exists;
===================================
*/

CREATE TABLE IF NOT EXISTS users (
    user_id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
    name VARCHAR(50) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NULL,
    avatar VARCHAR(255) NOT NULL DEFAULT '/myServer/Images/Avtar/default.png',
    bio VARCHAR(100) DEFAULT 'Stay! Ahead, Follow the Revolution',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    acStatus BOOLEAN DEFAULT 1,
    follower_count BIGINT DEFAULT 0,
    following_count BIGINT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  oauth_id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  provider_name VARCHAR(50) NOT NULL,
  provider_account_id VARCHAR(255) NOT NULL,
  provider_email VARCHAR(255),
  access_token TEXT,
  refresh_token TEXT,
  expires_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_provider_account (provider_name, provider_account_id),
  INDEX idx_user_id (user_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS roles (
  user_id CHAR(36) PRIMARY KEY,
  role_code INT NOT NULL DEFAULT 0,
  permoter_id CHAR(36) DEFAULT 'system',
  role_name ENUM('user', 'moderator', 'admin', 'verified') NOT NULL DEFAULT 'user',
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

/*
===================================
  🧑‍💻Create session Store table if not exists;
===================================
*/

CREATE TABLE IF NOT EXISTS merge_request (
  request_id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  ip VARCHAR(45),
  isUsed BOOLEAN DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_id (user_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);


CREATE TABLE IF NOT EXISTS user_sessions (
    session_id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    user_id CHAR(36) NOT NULL,
    ip VARCHAR(45),
    country VARCHAR(64),
    region VARCHAR(128),
    city VARCHAR(128),
    latitude DECIMAL(10,7),
    longitude DECIMAL(10,7),
    isp VARCHAR(255),
    user_agent TEXT,
    browser VARCHAR(64),
    browser_version VARCHAR(32),
    os VARCHAR(64),
    device_type VARCHAR(64) DEFAULT 'desktop',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_at TIMESTAMP NULL DEFAULT NULL,
    last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_user_active_sessions (user_id, revoked, last_seen_at),
    INDEX idx_revoked_sessions (revoked, revoked_at)
);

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

CREATE TABLE IF NOT EXISTS validationToken (
    token_id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    session_id CHAR(36) NOT NULL,
    username CHAR(50) NOT NULL,
    email VARCHAR(100) NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    isUsed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP NULL DEFAULT NULL,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY uq_validation_token_hash (token_hash),
    INDEX idx_user_validation (user_id, isUsed, expires_at),
    INDEX idx_validation_expiry (expires_at)
);

/*
===================================
  🖼️ POST Table
===================================
*/

CREATE TABLE IF NOT EXISTS posts (
    safety_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  post_id CHAR(36) PRIMARY KEY DEFAULT (UUID()),
  post_sr BIGINT AUTO_INCREMENT UNIQUE,
  user_id CHAR(36) NOT NULL,
  images_url JSON NOT NULL,
  caption TEXT,
  moderationLevel TINYINT NOT NULL,
  totalViews BIGINT UNSIGNED NOT NULL DEFAULT 0,
  totalLike BIGINT DEFAULT 0,
  totalComment BIGINT DEFAULT 0,
  totalDislike BIGINT DEFAULT 0,
  totalSave BIGINT DEFAULT 0,
  post_moment VARCHAR(100) NOT NULL,
  canComment BOOLEAN DEFAULT 1,
  likeCount BOOLEAN DEFAULT 1,
  canSave VARCHAR(50) DEFAULT "Everyone",
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(10) NOT NULL DEFAULT "published",
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_user_id (user_id),
  INDEX idx_moments (status, post_moment),
  INDEX idx_article_latest (post_moment, post_sr DESC, status),
  INDEX idx_article_top (post_moment, explore_score DESC, post_sr DESC, status),
  explore_score BIGINT GENERATED ALWAYS AS (COALESCE(totalLike,0) + 2 * COALESCE(totalComment,0) + 3 * COALESCE(totalSave,0)) VIRTUAL,
  INDEX idx_explore_trending (status, explore_score DESC, post_sr DESC),
  INDEX idx_explore_latest (status, post_sr DESC),
  INDEX idx_explore_week (status, created_at),
  FULLTEXT INDEX ft_explore_caption (caption)
);


-- Schema for new tables. Run npm run migrate:articles for existing installations.
-- posts remains the parent for authorship, publication time, media and engagement.
CREATE TABLE IF NOT EXISTS article_documents (
    post_id CHAR(36) NOT NULL PRIMARY KEY,
    title VARCHAR(100) CHARACTER SET utf8mb4 NOT NULL,
    description VARCHAR(300) CHARACTER SET utf8mb4 NOT NULL,
    has_cover BOOLEAN NOT NULL,
    minutes SMALLINT UNSIGNED NOT NULL,
    is_legacy BOOLEAN NOT NULL DEFAULT FALSE,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS article_content (
    post_id CHAR(36) NOT NULL PRIMARY KEY,
    content JSON NOT NULL,
    FOREIGN KEY (post_id) REFERENCES article_documents(post_id) ON DELETE CASCADE
);

-- Project posts and downloadable releases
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

-- Derived file statistics only. Access always follows the current parent post.
CREATE TABLE IF NOT EXISTS project_languages (
    post_id CHAR(36) NOT NULL,
    language VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    bytes BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, language),
    INDEX idx_language_project (language, post_id),
    FOREIGN KEY (post_id) REFERENCES projects(post_id) ON DELETE CASCADE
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

CREATE TABLE IF NOT EXISTS post_views (
    post_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    watch_source ENUM('feed','detail') NOT NULL DEFAULT 'detail',
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS likes (
  like_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, post_id),
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_like (post_id, user_id),
  INDEX idx_user_id (user_id)
);

CREATE TABLE IF NOT EXISTS dislikes (
  disLikeId BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, post_id),
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_like (post_id, user_id),
  INDEX idx_user_id (user_id)
);

CREATE TABLE IF NOT EXISTS post_reaction_pending (
    target_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    like_delta TINYINT NOT NULL,
    dislike_delta TINYINT NOT NULL DEFAULT 0,
    queued_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (target_id, user_id),
    INDEX oldest_pending (queued_at),
    FOREIGN KEY (target_id) REFERENCES posts(post_id) ON DELETE CASCADE
);

/*
=========================
      💬Comment table
=========================
*/
CREATE TABLE IF NOT EXISTS comments (
    safety_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  commentID CHAR(36) PRIMARY KEY DEFAULT(UUID()),
  comment_sr BIGINT AUTO_INCREMENT UNIQUE,
  post_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  comment TEXT NOT NULL,
  warnCategory JSON DEFAULT NULL,
  isPinned BOOLEAN DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  totalLike BIGINT DEFAULT 0,
  report_count INT DEFAULT 0,
  isAccepted BOOLEAN DEFAULT 0,
  isBlocked BOOLEAN DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_comment_actor (post_id, user_id, isBlocked),
  INDEX idx_comment_cursor (post_id, isBlocked, score, comment_sr),
  INDEX idx_comment_isPinned (isPinned)
);

CREATE TABLE IF NOT EXISTS commentLikes (
  commentLikeID INT AUTO_INCREMENT PRIMARY KEY,
  post_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  commentID CHAR(36) NOT NULL,
  UNIQUE(commentID,user_id),
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (commentID) REFERENCES comments(commentID) ON DELETE CASCADE,
  INDEX idx_commentLike (commentID, post_id, user_id),
  INDEX idx_commentByPost (post_id)
);

CREATE TABLE IF NOT EXISTS comment_reaction_pending (
    target_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    like_delta TINYINT NOT NULL,
    dislike_delta TINYINT NOT NULL DEFAULT 0,
    queued_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (target_id, user_id),
    INDEX oldest_pending (queued_at),
    FOREIGN KEY (target_id) REFERENCES comments(commentID) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS postReports (
  report_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  reason VARCHAR(32) NOT NULL DEFAULT 'other',
  details VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id,post_id),
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_post_id (post_id)
);


CREATE TABLE IF NOT EXISTS savePost (
  savePost_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  UNIQUE(user_id,post_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS commentReports (
  report_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  post_id CHAR(36) NOT NULL,
  commentID CHAR(36) NOT NULL,
  UNIQUE(post_id,commentID, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (commentID) REFERENCES comments(commentID) ON DELETE CASCADE
);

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





CREATE TABLE IF NOT EXISTS follows (
  follower_id CHAR(36) NOT NULL,
  following_id CHAR(36) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id,following_id),
  INDEX idx_following (follower_id,following_id)
);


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

CREATE TABLE IF NOT EXISTS tags (
    tag_id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    tag_name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS post_tags (
    post_id CHAR(21) NOT NULL,
    tag_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, tag_id),
    INDEX idx_post_tags_tag (tag_id, post_id),

    FOREIGN KEY (tag_id) REFERENCES tags(tag_id) ON DELETE CASCADE
);

/* MGMT Interactions by post tags */
CREATE TABLE IF NOT EXISTS user_tag_interactions (
    user_id CHAR(36) NOT NULL,
    tag_id BIGINT UNSIGNED NOT NULL,

    likes_count INT UNSIGNED NOT NULL DEFAULT 0,
    comment_count INT UNSIGNED NOT NULL DEFAULT 0,
    save_count INT UNSIGNED NOT NULL DEFAULT 0,
    view_count INT UNSIGNED NOT NULL DEFAULT 0,
    profile_open_count INT UNSIGNED NOT NULL DEFAULT 0,

    updated_at TIMESTAMP NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (user_id, tag_id),

    INDEX idx_tag_interactions_ranking (
        user_id,
        likes_count,
        save_count
    ),

    FOREIGN KEY (tag_id) REFERENCES tags(tag_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);


/* like and comment all other interaction data */
CREATE TABLE IF NOT EXISTS interaction_events (
    event_id BIGINT AUTO_INCREMENT PRIMARY KEY,

    interaction_id BIGINT NULL, -- retained for legacy events
    user_id CHAR(36),
    target_user_id CHAR(36),
    comment_id CHAR(36),
    visit_id CHAR(36),
    post_id CHAR(36),

    event_type VARCHAR(30),

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uniq_profile_visit (user_id, visit_id),
    INDEX idx_actor_post_event (user_id, post_id, event_type),
    INDEX(interaction_id),
    INDEX(post_id),
    INDEX(event_type)
);

CREATE TABLE IF NOT EXISTS follow_sources (
    source_id BIGINT AUTO_INCREMENT PRIMARY KEY,

    follower_id CHAR(36) NOT NULL,
    following_id CHAR(36) NOT NULL,

    source_post_id CHAR(36),
    source_moment VARCHAR(100),
    source_surface VARCHAR(16),
    INDEX idx_follow_source (follower_id, following_id),
    INDEX idx_source_post (source_post_id, created_at),

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Profile metadata and the two manually ordered project slots.
CREATE TABLE IF NOT EXISTS profile_details (
    user_id CHAR(36) PRIMARY KEY,
    location VARCHAR(80) NOT NULL DEFAULT '',
    website VARCHAR(512) NOT NULL DEFAULT '',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS profile_pins (
    user_id CHAR(36) NOT NULL,
    slot TINYINT UNSIGNED NOT NULL,
    post_id CHAR(36) NOT NULL,
    PRIMARY KEY (user_id, slot),
    UNIQUE KEY uq_profile_project (user_id, post_id),
    CHECK (slot IN (1, 2)),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES projects(post_id) ON DELETE CASCADE
);

-- One row per action, written atomically with its source. Removed content
-- disappears from the calendar without revoking permanent achievements.
CREATE TABLE IF NOT EXISTS profile_contributions (
    user_id CHAR(36) NOT NULL,
    kind ENUM('moment','article','project','comment','solution','edit','release') NOT NULL,
    source_id CHAR(36) NOT NULL,
    post_id CHAR(36) NOT NULL,
    comment_id CHAR(36),
    occurred_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, kind, source_id),
    INDEX idx_contribution_calendar (user_id, occurred_at),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
    FOREIGN KEY (comment_id) REFERENCES comments(commentID) ON DELETE CASCADE
);

-- One row per restricted account, indexed by absolute Redis epoch milliseconds.
CREATE TABLE IF NOT EXISTS rate_limit_blocks (
    user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    expires_at BIGINT UNSIGNED NOT NULL,
    key_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    INDEX idx_rate_block_expiry (expires_at, user_key)
);

CREATE TABLE IF NOT EXISTS chat_preferences (
    user_id CHAR(36) PRIMARY KEY,
    audience VARCHAR(12) NOT NULL DEFAULT 'everyone',
    ghost BOOLEAN NOT NULL DEFAULT 0,
    show_online BOOLEAN NOT NULL DEFAULT 1,
    show_seen BOOLEAN NOT NULL DEFAULT 0,
    name_color CHAR(7) NOT NULL DEFAULT '#c4b5fd',
    bubble_color CHAR(7) NOT NULL DEFAULT '#513c94',
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_blocks (
    user_id CHAR(36) NOT NULL,
    blocked_id CHAR(36) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, blocked_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_2fa (
    user_id CHAR(36) NOT NULL PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    encrypted_secret VARBINARY(512),
    last_used_step BIGINT,
    enabled_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_recovery_codes (
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    user_id CHAR(36) NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    used_at DATETIME DEFAULT NULL,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_recovery_user (user_id)
);

CREATE TABLE IF NOT EXISTS totp_returns (
    session_id CHAR(36) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    device_id CHAR(36) NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    expires_at BIGINT UNSIGNED NOT NULL,
    UNIQUE KEY one_return_per_browser (user_id, device_id),
    INDEX return_expiry (expires_at),
    FOREIGN KEY (session_id) REFERENCES session_credentials(session_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user_2fa(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS events (
    safety_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
    event_id CHAR(36) PRIMARY KEY,
    host_id CHAR(36) NOT NULL,
    revision INT UNSIGNED NOT NULL,
    published BOOLEAN NOT NULL DEFAULT FALSE,
    kind ENUM('meetup','hackathon') NOT NULL,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    format ENUM('Online','In person','Hybrid') NOT NULL,
    zone VARCHAR(80) NOT NULL,
    starts BIGINT UNSIGNED,
    ends BIGINT UNSIGNED,
    link VARCHAR(2048) NOT NULL,
    schedule JSON NOT NULL,
    has_cover BOOLEAN NOT NULL,
    updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX event_feed (published,starts,event_id),
    INDEX host_events (host_id,published,event_id),
    CHECK (NOT published OR (starts IS NOT NULL AND ends IS NOT NULL AND ends>starts AND has_cover)),
    FOREIGN KEY (host_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS event_covers (
    event_id CHAR(36) PRIMARY KEY,
    image MEDIUMBLOB NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS event_bookmarks (
    user_id CHAR(36) NOT NULL,
    event_id CHAR(36) NOT NULL,
    PRIMARY KEY (user_id,event_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

-- No record means age unknown. Do not infer adulthood from account tenure.
CREATE TABLE IF NOT EXISTS account_eligibility (
    user_id CHAR(36) PRIMARY KEY,
    age_band ENUM('teen','adult') NOT NULL,
    guardian_approved_at DATETIME(3) DEFAULT NULL,
    policy_version SMALLINT UNSIGNED NOT NULL,
    recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CHECK ((age_band='teen' AND guardian_approved_at IS NOT NULL)
        OR (age_band='adult' AND guardian_approved_at IS NULL)),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
-- This consent has no effect on ML training or chat. No row means no profiling.
CREATE TABLE IF NOT EXISTS recommendation_preferences (
    user_id CHAR(36) PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);
