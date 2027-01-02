-- Derived file statistics only. Access always follows the current parent post.
CREATE TABLE IF NOT EXISTS project_languages (
    post_id CHAR(36) NOT NULL,
    language VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    bytes BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, language),
    INDEX idx_language_project (language, post_id),
    FOREIGN KEY (post_id) REFERENCES projects(post_id) ON DELETE CASCADE
);
