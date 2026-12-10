import redis from "../../../../Controllers/src/config/redis.js";

export async function applyLikeCache(posts, userId) {
    const read = redis.multi();
    const keys = posts.map(({ post_id }) => ({
        count: `post:likes:count:${post_id}`,
        members: `post:likes:set:${post_id}`,
    }));
    for (const { count, members } of keys) {
        read.get(count);
        read.sIsMember(members, userId);
    }

    const cached = await read.exec();
    const hydrate = redis.multi();
    let hasMisses = false;
    for (const [i, post] of posts.entries()) {
        const count = cached[2 * i];
        if (count === null) {
            hasMisses = true;
            hydrate.set(keys[i].count, String(post.totalLike));
            if (post.isLiked) hydrate.sAdd(keys[i].members, userId);
            post.totalLike = Number(post.totalLike);
            post.isLiked = Boolean(post.isLiked);
        } else {
            post.totalLike = Number(count);
            post.isLiked = Boolean(cached[2 * i + 1]);
        }
    }
    if (hasMisses) await hydrate.exec();
}
