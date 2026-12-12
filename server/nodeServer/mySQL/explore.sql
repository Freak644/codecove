-- Run against the existing application database before deploying Explore.
CREATE TABLE IF NOT EXISTS post_views (
    post_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    watch_source ENUM('feed','detail') NOT NULL DEFAULT 'detail',
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

ALTER TABLE posts
  ADD totalViews BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD explore_public TINYINT GENERATED ALWAYS AS (visibility IN ('public','1') AND status IN ('published','publiced')) VIRTUAL,
  ADD explore_score BIGINT GENERATED ALWAYS AS (COALESCE(totalLike,0) + 2 * COALESCE(totalComment,0) + 3 * COALESCE(totalSave,0)) VIRTUAL,
  ADD INDEX idx_explore_trending (explore_public, explore_score DESC, post_sr DESC),
  ADD INDEX idx_explore_latest (explore_public, post_sr DESC),
  ADD INDEX idx_explore_week (explore_public, created_at),
  ADD FULLTEXT INDEX ft_explore_caption (caption);
