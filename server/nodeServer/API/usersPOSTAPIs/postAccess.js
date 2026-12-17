// Queries using these conditions alias posts as p and users as u.
export const publishedPost = "p.status IN ('published','publiced')";
export const publicExplorePost = publishedPost + " AND u.acStatus = 1";
