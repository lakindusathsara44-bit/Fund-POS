import pg from "pg";
import bcrypt from "bcryptjs";
const {Pool}=pg;
const {DATABASE_URL,ADMIN_USERNAME,ADMIN_PASSWORD}=process.env;
if(!DATABASE_URL||!ADMIN_USERNAME||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<12) throw new Error("Set DATABASE_URL, ADMIN_USERNAME and ADMIN_PASSWORD (minimum 12 characters)");
const pool=new Pool({connectionString:DATABASE_URL,ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:false}:undefined,max:1});
try {
 const exists=await pool.query("SELECT id FROM users WHERE role='head_admin' LIMIT 1");
 if(exists.rowCount) throw new Error("A Head Admin already exists; bootstrap refused");
 const hash=await bcrypt.hash(ADMIN_PASSWORD,12);
 const r=await pool.query("INSERT INTO users(username,display_name,password_hash,role) VALUES($1,$2,$3,'head_admin') RETURNING username", [ADMIN_USERNAME.toLowerCase(),process.env.ADMIN_DISPLAY_NAME||"Head Admin",hash]);
 console.log("Head Admin created:",r.rows[0].username);
} finally { await pool.end(); }