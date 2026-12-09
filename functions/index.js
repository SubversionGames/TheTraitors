const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { AccessToken } = require("livekit-server-sdk");
const admin = require("firebase-admin");

// ─── Firebase Admin ───────────────────────────────────────────
if (!admin.apps.length) {
    admin.initializeApp();
}

// ─── LiveKit credentials (Firebase Secret Manager) ────────────
// Before deploying, store these secrets once via CLI:
//   firebase functions:secrets:set LIVEKIT_API_KEY
//   firebase functions:secrets:set LIVEKIT_API_SECRET
// (Paste the actual values when prompted — they never go in code.)
const LIVEKIT_API_KEY    = defineSecret("LIVEKIT_API_KEY");
const LIVEKIT_API_SECRET = defineSecret("LIVEKIT_API_SECRET");

// ─── Game passwords (Firebase Secret Manager) ─────────────────
// Store once via CLI:
//   firebase functions:secrets:set GAME_PASSWORDS
// Value is a JSON string — paste exactly this (substituting real passwords):
//   {"host":["SVTr3Main","SVTr3Prod"],"player":"Player2026","presets":{"Alex714":{"name":"Alex","pronouns":"he/him"},...}}
// The presets object maps each per-player password to their name + pronouns.
const GAME_PASSWORDS = defineSecret("GAME_PASSWORDS");

// Adds new claims to whatever the account already has, so logging in as a
// player in one tab does not wipe the host claim from another tab.
async function mergeClaims(uid, newClaims) {
    const user = await admin.auth().getUser(uid);
    await admin.auth().setCustomUserClaims(uid, { ...(user.customClaims || {}), ...newClaims });
}

// ─── verifyLogin ──────────────────────────────────────────────
// POST /verifyLogin
// Body: { password: "...", uid: "..." }   (uid = Firebase Auth anonymous UID)
//
// Returns:
//   200 { role: "host"|"player", hostType: "seated"|"observer"|null,
//          name: "...", pronouns: "..." }
//   401 { error: "Invalid password" }
//
// Sets a custom Firebase Auth claim on the uid so database.rules.json
// can enforce role-based access server-side.
exports.verifyLogin = onRequest(
    {
        cors: true,
        region: "us-central1",
        secrets: [GAME_PASSWORDS],
    },
    async (req, res) => {
        if (req.method !== "POST") {
            res.status(405).json({ error: "Method not allowed" });
            return;
        }

        const { password, uid } = req.body || {};
        if (!password || !uid) {
            res.status(400).json({ error: "Missing password or uid" });
            return;
        }

        // Parse the passwords secret (JSON string)
        let passwords;
        try {
            passwords = JSON.parse(GAME_PASSWORDS.value());
        } catch (e) {
            console.error("Failed to parse GAME_PASSWORDS secret:", e);
            res.status(500).json({ error: "Server configuration error" });
            return;
        }

        const { host: hostPasswords, player: playerPassword, presets } = passwords;

        // ── Check host passwords ────────────────────────────────
        if (Array.isArray(hostPasswords) && hostPasswords.includes(password)) {
            const hostType = password === hostPasswords[0] ? "seated" : "observer";
            await mergeClaims(uid, { host: true, hostType });
            res.status(200).json({ role: "host", hostType, name: null, pronouns: null });
            return;
        }

        // ── Check per-player (preset) passwords ─────────────────
        if (presets && presets[password]) {
            const { name, pronouns } = presets[password];
            await mergeClaims(uid, { player: true });
            res.status(200).json({ role: "player", hostType: null, name, pronouns });
            return;
        }

        // ── Check generic player password ───────────────────────
        if (password === playerPassword) {
            await mergeClaims(uid, { player: true });
            res.status(200).json({ role: "player", hostType: null, name: null, pronouns: null });
            return;
        }

        // ── Wrong password ──────────────────────────────────────
        res.status(401).json({ error: "Invalid password" });
    }
);

// ─── livekitToken ─────────────────────────────────────────────
// GET /livekitToken?room=main&identity=PlayerName
// Authorization: Bearer <Firebase ID token>
//
// Returns JSON: { token: "eyJ..." }
exports.livekitToken = onRequest(
    {
        cors: true,
        region: "us-central1",
        secrets: [LIVEKIT_API_KEY, LIVEKIT_API_SECRET],
    },
    async (req, res) => {
        if (req.method !== "GET") {
            res.status(405).json({ error: "Method not allowed" });
            return;
        }

        // ── Auth check ──────────────────────────────────────────
        const authHeader = req.headers.authorization || "";
        if (!authHeader.startsWith("Bearer ")) {
            res.status(401).json({ error: "Unauthorized — missing token" });
            return;
        }
        const idToken = authHeader.slice(7);
        try {
            const decoded = await admin.auth().verifyIdToken(idToken);
            if (decoded.host !== true && decoded.player !== true) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }
        } catch (e) {
            console.error("Token verification failed:", e.message);
            res.status(401).json({ error: "Unauthorized — invalid token" });
            return;
        }

        // ── Input validation ────────────────────────────────────
        const room     = req.query.room;
        const identity = req.query.identity;

        if (!room || !identity) {
            res.status(400).json({ error: "Missing required params: room, identity" });
            return;
        }

        const roomName = "subversion-" + room.toLowerCase().replace(/[^a-z0-9-]/g, "");

        try {
            const token = new AccessToken(
                LIVEKIT_API_KEY.value(),
                LIVEKIT_API_SECRET.value(),
                {
                    identity: identity,
                    ttl:      "6h",
                }
            );

            token.addGrant({
                room:           roomName,
                roomJoin:       true,
                canPublish:     true,
                canSubscribe:   true,
                canPublishData: true,
            });

            const jwt = await token.toJwt();

            res.status(200).json({
                token:    jwt,
                room:     roomName,
                identity: identity,
                url:      "wss://subversion-the-traitors-h0coqxjc.livekit.cloud",
            });

        } catch (err) {
            console.error("Token generation failed:", err);
            res.status(500).json({ error: "Failed to generate token" });
        }
    }
);
