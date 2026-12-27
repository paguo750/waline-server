// Map Vercel/Neon integration env vars (POSTGRES_*) to the PG_* names Waline expects.
process.env.PG_HOST = process.env.PG_HOST || process.env.POSTGRES_HOST;
process.env.PG_USER = process.env.PG_USER || process.env.POSTGRES_USER;
process.env.PG_PASSWORD = process.env.PG_PASSWORD || process.env.POSTGRES_PASSWORD;
process.env.PG_DB = process.env.PG_DB || process.env.POSTGRES_DATABASE;
process.env.PG_PORT = process.env.PG_PORT || '5432';
if (!process.env.PG_SSL && (process.env.POSTGRES_HOST || '').includes('neon.tech')) {
  process.env.PG_SSL = 'true';
}

// Workaround for a think-loader crash: it sets `__filename` on the prototype of
// every loaded module export, which throws for function exports that have no
// prototype (async/arrow functions, e.g. @waline/vercel's akismet service).
// Pre-require the package's src files and give such exports an empty prototype.
try {
  const fs = require('node:fs');
  const path = require('node:path');
  const srcDir = path.join(__dirname, '..', 'node_modules', '@waline', 'vercel', 'src');
  const walk = (d) =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((ent) => {
      const p = path.join(d, ent.name);
      return ent.isDirectory() ? walk(p) : ent.name.endsWith('.js') ? [p] : [];
    });
  for (const file of walk(srcDir)) {
    try {
      const exp = require(file);
      if (typeof exp === 'function' && !exp.prototype) exp.prototype = {};
    } catch {
      // Files that need the thinkjs global are loaded later by thinkjs itself.
    }
  }
} catch {
  // Package layout differs; continue without the workaround.
}

const Waline = require('@waline/vercel');


// One-time DB init endpoint (temporary; removed after use).
const __INIT_TOKEN = '6588613d9b1113aef2fa484b9534a6d9';
const __DDL = "\nCREATE SEQUENCE IF NOT EXISTS wl_comment_seq;\nCREATE TABLE IF NOT EXISTS wl_comment (\n  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_comment_seq'),\n  user_id int DEFAULT NULL, comment text, anchor text,\n  insertedAt timestamp(0) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,\n  ip varchar(100) DEFAULT '', link varchar(255) DEFAULT NULL,\n  mail varchar(255) DEFAULT NULL, nick varchar(255) DEFAULT NULL,\n  pid int DEFAULT NULL, rid int DEFAULT NULL, sticky numeric DEFAULT NULL,\n  status varchar(50) NOT NULL DEFAULT '', \"like\" int DEFAULT NULL,\n  ua text, url varchar(255) DEFAULT NULL,\n  createdAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  updatedAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (id)\n);\nCREATE INDEX IF NOT EXISTS idx_comment_rid_url_status ON wl_comment (rid, url, status);\nCREATE SEQUENCE IF NOT EXISTS wl_counter_seq;\nCREATE TABLE IF NOT EXISTS wl_counter (\n  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_counter_seq'),\n  time int DEFAULT NULL, reaction0 int DEFAULT NULL, reaction1 int DEFAULT NULL,\n  reaction2 int DEFAULT NULL, reaction3 int DEFAULT NULL, reaction4 int DEFAULT NULL,\n  reaction5 int DEFAULT NULL, reaction6 int DEFAULT NULL, reaction7 int DEFAULT NULL,\n  reaction8 int DEFAULT NULL, url varchar(255) NOT NULL DEFAULT '',\n  createdAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  updatedAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (id)\n);\nCREATE SEQUENCE IF NOT EXISTS wl_users_seq;\nCREATE TABLE IF NOT EXISTS wl_users (\n  id int check (id > 0) NOT NULL DEFAULT NEXTVAL ('wl_users_seq'),\n  display_name varchar(255) NOT NULL DEFAULT '', email varchar(255) NOT NULL DEFAULT '',\n  password varchar(255) NOT NULL DEFAULT '', type varchar(50) NOT NULL DEFAULT '',\n  label varchar(255) DEFAULT NULL, url varchar(255) DEFAULT NULL, avatar text DEFAULT NULL,\n  github varchar(255) DEFAULT NULL, twitter varchar(255) DEFAULT NULL,\n  facebook varchar(255) DEFAULT NULL, google varchar(255) DEFAULT NULL,\n  weibo varchar(255) DEFAULT NULL, qq varchar(255) DEFAULT NULL,\n  oidc varchar(255) DEFAULT NULL, huawei varchar(255) DEFAULT NULL,\n  \"2fa\" varchar(32) DEFAULT NULL,\n  createdAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  updatedAt timestamp(0) without time zone NULL DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (id)\n);\n";
async function __initDb(req, res) {
  const { Client } = require('pg');
  const client = new Client({
    host: process.env.PG_HOST, user: process.env.PG_USER,
    password: process.env.PG_PASSWORD, database: process.env.PG_DB,
    port: Number(process.env.PG_PORT || 5432),
    ssl: process.env.PG_SSL === 'true' ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  try {
    await client.query(__DDL);
    const r = await client.query("select table_name from information_schema.tables where table_schema='public' order by table_name");
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, tables: r.rows.map((x) => x.table_name) }));
  } finally {
    await client.end();
  }
}

const __walineHandler = Waline({});
module.exports = async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname === '/__init_db__' && u.searchParams.get('token') === __INIT_TOKEN) {
      await __initDb(req, res);
      return;
    }
  } catch (e) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: String(e && e.message || e) }));
    return;
  }
  return __walineHandler(req, res);
};

