-- One row per restricted account, indexed by absolute Redis epoch milliseconds.
CREATE TABLE IF NOT EXISTS rate_limit_blocks (
    user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    expires_at BIGINT UNSIGNED NOT NULL,
    key_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    INDEX idx_rate_block_expiry (expires_at, user_key)
);
