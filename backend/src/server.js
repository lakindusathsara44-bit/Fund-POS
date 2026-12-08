import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import pg from "pg";
import { router } from "./routes.js";
import { pool } from "./db.js";
import { liveEvents } from "./events.js";
const {Client}=pg;
const app=express();
app.disable("x-powered-by");
app.set("trust proxy",1);
app.use(helmet());
const origins=(process.env.ALLOWED_ORIGINS||"").split(",").map(v=>v.trim()).filter(Boolean);
app.use(cors({origin:(origin,cb)=>!origin||origins.includes(origin)?cb(null,true):cb(new Error("Origin not allowed")),methods:["GET","POST","PATCH","OPTIONS"],allowedHeaders:["Content-Type","Authorization"]}));
app.use(express.json({limit:"32kb"}));
app.use("/api/auth/login",rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:true,legacyHeaders:false}));
app.get("/health",async(_req,res)=>{await pool.query("SELECT 1");res.json({status:"ok",database:"connected"});});
app.use("/api",router);
app.use((error,_req,res,_next)=>{console.error("API error",error.message);res.status(500).json({error:"Something went wrong. Please try again."});});
const port=Number(process.env.PORT||10000);
app.listen(port,"0.0.0.0",()=>console.log("Fund-POS API listening on "+port));
let listener, retryDelay=1000;
async function connectNotifications(){
 try{
  listener=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:false}:undefined});
  await listener.connect(); await listener.query("LISTEN fund_pos_updates"); retryDelay=1000;
  listener.on("notification",msg=>{if(msg.channel==="fund_pos_updates")liveEvents.emit("update",msg.payload||"{}");});
  listener.on("error",()=>{try{listener.end();}catch{} setTimeout(connectNotifications,retryDelay);retryDelay=Math.min(retryDelay*2,30000);});
  listener.on("end",()=>{setTimeout(connectNotifications,retryDelay);retryDelay=Math.min(retryDelay*2,30000);});
 }catch(error){console.error("Realtime listener unavailable:",error.message);setTimeout(connectNotifications,retryDelay);retryDelay=Math.min(retryDelay*2,30000);}
}
connectNotifications();