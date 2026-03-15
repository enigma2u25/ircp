
require("dotenv").config();
const express = require("express");
const bodyParser = require("body-parser");
const session = require("express-session");
const { Pool } = require("pg");
const nodemailer = require("nodemailer");
const twilio = require("twilio");
const QRCode = require("qrcode");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static("public"));
app.use(session({
  secret: "icpa_secret",
  resave: false,
  saveUninitialized: true
}));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function initDB(){
await pool.query(`
CREATE TABLE IF NOT EXISTS signups(
id SERIAL PRIMARY KEY,
name TEXT,
email TEXT,
phone TEXT,
plant TEXT,
shift TEXT,
created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)
`);
}
initDB();

const transporter = nodemailer.createTransport({
service:"gmail",
auth:{
user:process.env.EMAIL_USER,
pass:process.env.EMAIL_PASS
}
});

const twilioClient = twilio(process.env.TWILIO_SID, process.env.TWILIO_TOKEN);

app.post("/signup", async (req,res)=>{

const {name,email,phone,plant,shift}=req.body;

await pool.query(
"INSERT INTO signups(name,email,phone,plant,shift) VALUES($1,$2,$3,$4,$5)",
[name,email,phone,plant,shift]
);

try{
await transporter.sendMail({
from:process.env.EMAIL_USER,
to:email,
subject:"ICPA Pre‑Registration Confirmation",
html:`
<h2>Registration Received</h2>
<p>Hello ${name},</p>
<p>Your ICPA registration has been received.</p>
<ul>
<li>Plant: ${plant}</li>
<li>Shift: ${shift}</li>
<li>Phone: ${phone}</li>
</ul>
`
});
}catch(e){console.log("Email error",e)}

try{
await twilioClient.messages.create({
body:`ICPA Registration Confirmed. Plant: ${plant} Shift: ${shift}`,
from:process.env.TWILIO_PHONE,
to:phone
});
}catch(e){console.log("SMS error",e)}

res.json({success:true});

});

app.post("/admin-login",(req,res)=>{
if(req.body.password===process.env.ADMIN_PASSWORD){
req.session.admin=true;
return res.json({success:true});
}
res.json({success:false});
});

function requireAdmin(req,res,next){
if(!req.session.admin){return res.status(401).send("Unauthorized")}
next();
}

app.get("/api/signups",requireAdmin, async(req,res)=>{
const result = await pool.query("SELECT * FROM signups ORDER BY created_at DESC");
res.json(result.rows);
});

app.get("/api/export",requireAdmin, async(req,res)=>{

const result = await pool.query("SELECT * FROM signups");

let csv="Name,Email,Phone,Plant,Shift,Date\n";
result.rows.forEach(r=>{
csv+=`${r.name},${r.email},${r.phone},${r.plant},${r.shift},${r.created_at}\n`
});

res.header("Content-Type","text/csv");
res.attachment("registrations.csv");
res.send(csv);

});

app.get("/generate-qr", async(req,res)=>{

const url = process.env.PUBLIC_URL || "http://localhost:3000";
const qr = await QRCode.toDataURL(url);

res.send(`<h2>ICPA Registration QR</h2><img src="${qr}" width="300">`);

});

app.listen(PORT,()=>console.log("Server running on",PORT));
