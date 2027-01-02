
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
