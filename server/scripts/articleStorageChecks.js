// Imported by the isolated article harness only. The schema and both auth
// sessions are disposable. No application connection settings are used.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { migrateArticles } from "../nodeServer/mySQL/migrateArticles.js";

export async function checkUpgrade(connection, schema) {
    await connection.query(`CREATE DATABASE old_articles;
        USE old_articles;
        CREATE TABLE posts LIKE echonexy_db.posts;
        ALTER TABLE posts DROP INDEX idx_article_latest, DROP INDEX idx_article_top;
        CREATE TABLE article_documents (
            post_id CHAR(36) PRIMARY KEY REFERENCES posts(post_id),
            title VARCHAR(100) NOT NULL, description VARCHAR(300) NOT NULL,
            has_cover BOOLEAN NOT NULL, minutes SMALLINT UNSIGNED NOT NULL, blocks JSON NOT NULL,
            FOREIGN KEY(post_id) REFERENCES posts(post_id) ON DELETE CASCADE
        )`);
    const blocks = [{type:"h2",runs:[[1,"Résumé 🚀"]]}, {type:"break"}, {type:"pre",runs:[[0,"a < b && b > c"]]}];
    const caption = "Old article 📝\n" + "雪".repeat(5100);
    const insert = `INSERT INTO posts (post_id,user_id,images_url,caption,moderationLevel,post_moment,created_at)
                    VALUES (?,?,JSON_ARRAY(),?,0,'article','2020-01-01 01:02:03')`;
    await connection.execute(insert, ["formatted","old-owner","Title\nDescription"]);
    await connection.execute("INSERT INTO article_documents VALUES ('formatted','Title','Description',0,1,?)", [JSON.stringify(blocks)]);
    for (let i=0;i<102;i++) await connection.execute(insert,["legacy"+i,"old-owner",caption]);
    await connection.query(schema);
    await connection.execute("INSERT INTO article_content VALUES ('formatted',JSON_ARRAY())");
    await assert.rejects(migrateArticles(connection), /Conflicting article copies/);
    const [[old]] = await connection.execute("SELECT blocks FROM article_documents WHERE post_id='formatted'");
    assert.deepEqual(old.blocks,blocks);
    await connection.execute("DELETE FROM article_content WHERE post_id='formatted'");
    await migrateArticles(connection);
    await migrateArticles(connection);
    const [rows] = await connection.execute(`SELECT p.post_id,p.user_id,p.caption,d.blocks,d.is_legacy,c.content,
        d.updated_at=p.created_at AS preserved FROM posts p JOIN article_documents d USING(post_id)
        JOIN article_content c USING(post_id)`);
    assert.equal(rows.length,103);
    for (const row of rows) {
        assert.equal(row.user_id,"old-owner");
        assert.equal(row.preserved,1);
        assert.equal(row.blocks,null);
        if (row.post_id === "formatted") assert.deepEqual(row.content,blocks);
        else {
            assert.equal(row.is_legacy,1);
            assert.equal(row.caption,"Old article 📝");
            assert.equal(row.content[0].runs[0][1],caption);
        }
    }
    await connection.query("USE echonexy_db");
    await migrateArticles(connection);
    console.log("Migration passed for 103 articles, repeat run, conflict guard and fresh install");
}

function api(actor) {
    const cookie = "myAuthToken="+actor.cookie+"; myDeviceToken="+actor.browserCookie+"; myRefreshToken="+actor.refreshCookie;
    return async (path, method="GET", body, key) => {
        const headers = {cookie,origin:"http://localhost:8080"};
        if (key) headers["Idempotency-Key"] = key;
        if (body && !(body instanceof FormData)) {
            headers["Content-Type"] = "application/json";
            body = JSON.stringify(body);
        }
        const result = await fetch("http://127.0.0.1:"+actor.testPort+path,{method,headers,body});
        const data = await result.json();
        return {status:result.status,data};
    };
}

export async function checkWrites(db, accounts) {
    const [owner,other] = accounts.map(api);
    const article = {title:"文".repeat(100),description:"🙌".repeat(300),cover:false,
        blocks:[{type:"p",runs:[[1,"🔥".repeat(4999)],[2,"é"]]}]};
    function publish(key) {
        const form = new FormData();
        form.set("postType","article");
        form.set("canComment","true");
        form.set("canSave","true");
        form.set("article",JSON.stringify(article));
        return owner("/writePost/CreatePost","POST",form,key);
    }
    const totals = async () => (await db.execute(`SELECT (SELECT COUNT(*) FROM posts) AS posts,
        (SELECT COUNT(*) FROM article_documents) AS docs, (SELECT COUNT(*) FROM article_content) AS bodies`))[0][0];
    const before = await totals();
    await db.query(`CREATE TRIGGER fail_insert BEFORE INSERT ON article_content
        FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced insert failure'`);
    assert.equal((await publish(randomUUID())).status,500);
    await db.query("DROP TRIGGER fail_insert");
    assert.deepEqual(await totals(),before);
    const key = randomUUID();
    const results = await Promise.all([publish(key),publish(key)]);
    assert.deepEqual(results.map(r => r.status).sort(),[200,201]);
    const id = results[0].data.postData.post_id;
    assert.equal(results[1].data.postData.post_id,id);
    const detail = async () => (await other("/readPost/getCrntPost?post_id="+id)).data.pass.article;
    const first = await detail();
    assert.deepEqual(first.blocks,article.blocks);
    assert.equal(first.title,article.title);
    assert.equal(first.description,article.description);
    function edit(client, text) {
        return client("/writePost/editPost","PATCH",{post_id:id,revision:first.revision,
            article:{...article,title:text,blocks:[{type:"quote",runs:[[2,text]]}]}});
    }
    await db.query(`CREATE TRIGGER fail_edit BEFORE UPDATE ON article_content
        FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced edit failure'`);
    assert.equal((await edit(owner,"Fails")).status,500);
    await db.query("DROP TRIGGER fail_edit");
    assert.deepEqual(await detail(),first);
    assert.equal((await edit(other,"Denied")).status,404);
    const edits = await Promise.all([edit(owner,"Left"),edit(owner,"Right")]);
    assert.deepEqual(edits.map(r => r.status).sort(),[200,409]);
    const updated = await detail();
    assert.equal(updated.title,updated.blocks[0].runs[0][1]);
    assert.equal(updated.revision,2);
    const titleOnly = await owner("/writePost/editPost","PATCH",{
        post_id:id, revision:updated.revision,
        article:{...article,title:"Metadata only",blocks:updated.blocks},
    });
    assert.equal(titleOnly.status,200);
    assert.deepEqual((await detail()).blocks, updated.blocks);
    const remove = client => client("/writePost/deletePost","DELETE",{post_id:id});
    assert.equal((await remove(other)).status,403);
    assert.equal((await remove(owner)).status,200);
    assert.deepEqual(await totals(),before);
    console.log("MySQL insert/edit rollback, duplicate publishing, Unicode, edit race, permissions and cascade passed");
}

// Explain the actual bound statements from the API, including a deep cursor,
// against a mix of articles and other posts. No production logging or probes.
export async function checkFeed(db, actor) {
    await db.query(`INSERT INTO users(user_id,name,username,email)
        WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<1000)
        SELECT CONCAT('author',n),'Test',CONCAT('author',n),CONCAT('author',n,'@example.invalid') FROM seq`);
    await db.query(`INSERT INTO posts(post_id,user_id,images_url,caption,moderationLevel,post_moment,totalLike)
        WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<200),
            dataset AS (SELECT (a.n-1)*100+b.n AS i FROM seq a JOIN seq b ON b.n<=100)
        SELECT CONCAT('bench',LPAD(i,16,'0')), CONCAT('author',1+FLOOR((i-1)/20)),JSON_ARRAY(),'Title',0,
            IF(i%20=0,'article','til'),i%97
        FROM dataset`);
    await db.query(`INSERT INTO article_documents(post_id,title,description,has_cover,minutes)
        SELECT post_id,caption,'Summary',0,3 FROM posts WHERE post_id LIKE 'bench%' AND post_moment='article'`);
    await db.query(`INSERT INTO article_content(post_id,content)
        SELECT post_id,JSON_ARRAY(JSON_OBJECT('type','p','runs',
            JSON_ARRAY(JSON_ARRAY(0,CONCAT('BODY_ONLY_',REPEAT('x',4990))))))
        FROM article_documents WHERE post_id LIKE 'bench%'`);
    await db.query("ANALYZE TABLE posts,article_documents,users");
    const get = api(actor);
    const statements = [];
    const original = db.query;
    db.query = function(sql,params) {
        statements.push({sql,params});
        return original.call(this,sql,params);
    };
    try {
        for (const tab of ["latest","top"]) {
            const url = "/readPost/articles?tab="+tab;
            statements.length = 0;
            const first = await get(url);
            assert.equal(first.status,200);
            assert.equal(first.data.items.length,15);
            assert.equal(statements.filter(s=>s.sql.includes("article_documents")).length,2);
            assert(!statements.some(s => /article_content|\bblocks\b|p\.caption/i.test(s.sql)));
            const payload = JSON.stringify(first.data);
            assert(!payload.includes("BODY_ONLY_"));
            assert(!first.data.items.some(post => "content" in post || "blocks" in post));
            const second = await get(url+"&cursor="+first.data.next);
            assert.equal(new Set([...first.data.items,...second.data.items].map(row=>row.post_id)).size,30);
            const order = tab === "top" ? "explore_score DESC,post_sr DESC" : "post_sr DESC";
            const [[cursor]] = await db.execute(`SELECT post_sr,explore_score FROM posts WHERE post_moment='article'
                ORDER BY ${order} LIMIT 1 OFFSET 800`);
            statements.length = 0;
            const deep = await get(url+"&cursor="+(tab==="top"?cursor.explore_score:0)+"."+cursor.post_sr);
            assert.equal(deep.data.items.length,15);
            const [expected] = await db.execute(`SELECT post_id FROM posts WHERE post_moment='article'
                ORDER BY ${order} LIMIT 15 OFFSET 801`);
            assert.deepEqual(deep.data.items.map(item => item.post_id),expected.map(item => item.post_id));
            const page = statements.filter(q=>q.sql.includes("article_documents"));
            assert.equal(page.length,1);
            const {sql,params} = page[0];
            console.log(tab, "first page with sidebar",Buffer.byteLength(payload),"bytes. Cursor page",
                Buffer.byteLength(JSON.stringify(deep.data)),"bytes");
            for (const [label,query] of [["baseline",sql.replace("FROM posts p JOIN users u",
                "FROM posts p IGNORE INDEX (idx_article_top,idx_article_latest) JOIN users u")],["indexed",sql]]) {
                const [[plan]] = await original.call(db,"EXPLAIN ANALYZE "+query,params);
                const lines = Object.values(plan)[0].split("\n").map(line=>line.trim());
                if (process.env.ARTICLE_EXPLAIN) console.log(lines.slice(0,22).join("\n"));
                console.log(tab,label,lines[0],lines.filter(s=>s.includes(" on p ") && !s.includes("Single-row")).map(s =>
                    s.slice(0,85)+" "+s.slice(s.lastIndexOf("(actual"))).join(" "));
            }
        }
    } finally {
        db.query = original;
    }
}
