ALTER TABLE posts
  MODIFY COLUMN explore_public TINYINT GENERATED ALWAYS AS (
    visibility IN ('public','1') AND status IN ('published','publiced')
  ) VIRTUAL;
