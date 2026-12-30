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
