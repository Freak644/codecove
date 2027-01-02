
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
