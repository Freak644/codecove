// Queries using this predicate alias the post as p and bind the viewer twice.
export const visibleToViewer = `(p.visibility IN ('public','1') OR p.user_id = ? OR
    (p.visibility = 'followers' AND EXISTS (
        SELECT 1 FROM follows f WHERE f.following_id = p.user_id AND f.follower_id = ?
    )))`;
