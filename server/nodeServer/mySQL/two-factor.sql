-- Additive migration. Apply before deploying the two-factor routes.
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
