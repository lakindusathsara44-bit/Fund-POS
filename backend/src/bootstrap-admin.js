import pg from "pg";
import bcrypt from "bcryptjs";
const {Pool}=pg;
const {DATABASE_ADMIN_URL,ADMIN_USERNAME,ADMIN_PASSWORD}=process.env;
if(!DATABASE_ADMIN_URL||!ADMIN_USERNAME||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<12||Buffer.byteLength(ADMIN_PASSWORD,"utf8")>72||!/^[a-z0-9._-]{3,40}$/i.test(ADMIN_USERNAME)) throw new Error("Set DATABASE_ADMIN_URL (database owner role), a valid 3-40 character ADMIN_USERNAME and ADMIN_PASSWORD (12-72 UTF-8 bytes)");
const pool=new Pool({connectionString:DATABASE_ADMIN_URL,ssl:{rejectUnauthorized:true},max:1});
try {
 const exists=await pool.query("SELECT id FROM users WHERE role='head_admin' LIMIT 1");
 if(exists.rowCount) throw new Error("A Head Admin already exists; bootstrap refused");
 const hash=await bcrypt.hash(ADMIN_PASSWORD,12);
 const r=await pool.query("INSERT INTO users(username,display_name,password_hash,role) VALUES($1,$2,$3,'head_admin') RETURNING username", [ADMIN_USERNAME.toLowerCase(),process.env.ADMIN_DISPLAY_NAME||"Head Admin",hash]);
 console.log("Head Admin created:",r.rows[0].username);
} finally { await pool.end(); }