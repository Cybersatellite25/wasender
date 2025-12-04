// SMART-RESET WHATSAPP API (Baileys v6.5.0 + CommonJS)

const express = require("express");
const bodyParser = require("body-parser");
const baileys = require("@whiskeysockets/baileys");
const qrcode = require("qrcode");
const fs = require("fs");

const { 
    default: makeWASocket, 
    initAuthCreds, 
    makeCacheableSignalKeyStore, 
    BufferJSON, 
    fetchLatestBaileysVersion 
} = baileys;

let qrImage = "";
let loginFailures = 0;

// Ensure auth folder exists
if (!fs.existsSync("./auth")) fs.mkdirSync("./auth");

function resetAuth() {
    console.log("⚠️ SMART RESET → Removing corrupted session...");
    fs.rmSync("./auth", { recursive: true, force: true });
    fs.mkdirSync("./auth");
}

function loadAuth() {
    try {
        const creds = JSON.parse(fs.readFileSync("./auth/creds.json","utf8"), BufferJSON.reviver);
        console.log("Loaded existing session.");
        return {
            creds,
            keys: makeCacheableSignalKeyStore({
                load: (type, ids) => {
                    let obj = {};
                    ids.forEach(id => {
                        const file = `./auth/${type}-${id}.json`;
                        if (fs.existsSync(file)) obj[id] = JSON.parse(fs.readFileSync(file));
                    });
                    return obj;
                },
                save: (type, data) => {
                    Object.keys(data).forEach(id => {
                        fs.writeFileSync(`./auth/${type}-${id}.json`, JSON.stringify(data[id], BufferJSON.replacer));
                    });
                }
            })
        };
    } catch {
        console.log("No session found → Creating new.");
        return {
            creds: initAuthCreds(),
            keys: makeCacheableSignalKeyStore({ load:()=>({}), save:()=>{} })
        };
    }
}

function saveAuth(state) {
    fs.writeFileSync("./auth/creds.json", JSON.stringify(state.creds, BufferJSON.replacer));
    console.log("Session saved.");
}

async function startWA() {
    qrImage = "";

    const state = loadAuth();
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        mobile: false,
        syncFullHistory: false,
        browser: ["Chrome", "Linux", "10"]
    });

    sock.ev.on("creds.update", () => saveAuth(state));

    sock.ev.on("connection.update", async (update) => {
        const { qr, connection } = update;

        console.log("Connection Update:", { qr: !!qr, connection });

        // QR appears
        if (qr) {
            loginFailures = 0;
            qrImage = await qrcode.toDataURL(qr);
            console.log("QR GENERATED");
        }

        // Connected successfully
        if (connection === "open") {
            console.log("WhatsApp Connected!");
            loginFailures = 0;
        }

        // Failed login
        if (connection === "close") {
            loginFailures++;
            console.log("Login failure count:", loginFailures);

            if (loginFailures >= 2) {
                resetAuth(); // Smart reset session
                loginFailures = 0;
            }

            console.log("Restarting WhatsApp client...");
            startWA();
        }
    });
}

startWA();

// SERVER
const app = express();
app.use(bodyParser.json());

app.get("/qr", (req, res) => {
    if (qrImage) return res.send(`<img src="${qrImage}" width="300">`);
    res.send("QR not ready…");
});

app.listen(3000, () => console.log("API running on port 3000"));
