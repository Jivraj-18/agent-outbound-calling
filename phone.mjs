// Places ONE real phone call through Twilio and runs the practice incident on it. No packages needed.
// The only number it can ring is MY_PHONE, your own. See README, "Real phone call".
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { IncidentCall } from "./engine.js";

const KEYS = { ask: { 1: "yes", 2: "no", 3: "repeat" }, confirm: { 9: "confirm", 2: "cancel", 3: "repeat" } };
const HINT = {
  ask: "Press 1 for yes, or 2 for no. Press 3 to hear it again.",
  confirm: "Press 9 to do it, or 2 to cancel.",
};

const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const say = (lines) => lines.map((l) => `<Say language="en-IN">${xml(l)}</Say>`).join('<Pause length="1"/>');

/** TwiML for Nova's next turn: speak and listen, or speak and hang up. */
export function twiml(call, lines, action) {
  const body = call.done
    ? `${say(lines)}<Hangup/>`
    : `<Gather input="dtmf speech" numDigits="1" language="en-IN" speechTimeout="auto" timeout="7" actionOnEmptyResult="true" method="POST" action="${xml(action)}">${say([...lines, HINT[call.stage]])}</Gather>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}

/** A key press wins over speech. An unknown key counts as an unclear answer. */
export const heard = (stage, { Digits, SpeechResult }) => (Digits ? KEYS[stage]?.[Digits] ?? "" : SpeechResult ?? "");

/** Twilio's request signature: HMAC-SHA1 over the URL followed by the sorted POST fields. */
export const sign = (token, url, params) =>
  createHmac("sha1", token).update(url + Object.keys(params).sort().map((k) => k + params[k]).join("")).digest("base64");

export function createHandler({ token, publicUrl, to, onEnd = () => {}, log = () => {} }) {
  const call = new IncidentCall();
  let started = false, ended = false;
  const finish = () => { if (!ended) { ended = true; onEnd(call); } };

  return (req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; if (body.length > 20_000) req.destroy(); });
    req.on("end", () => {
      const params = Object.fromEntries(new URLSearchParams(body));
      const expected = Buffer.from(sign(token, publicUrl + req.url, params));
      const given = Buffer.from(String(req.headers["x-twilio-signature"] ?? ""));
      if (req.method !== "POST" || given.length !== expected.length || !timingSafeEqual(given, expected) || params.To !== to)
        return res.writeHead(403).end();

      if (req.url === "/status") {
        // Hung up, busy, no answer or failed: nothing further can run.
        call.hangUp();
        log(`Call status: ${params.CallStatus}`);
        res.writeHead(204).end();
        return finish();
      }
      if (req.url !== "/voice") return res.writeHead(404).end();

      let lines;
      if (!started) { started = true; lines = call.start(); }
      else {
        const text = heard(call.stage, params);
        log(`You: ${params.Digits ? `[key ${params.Digits}] ` : ""}${text}`);
        lines = call.done ? ["This call is over. Goodbye."] : call.hear(text);
      }
      lines.forEach((l) => log(`Nova: ${l}`));
      res.writeHead(200, { "content-type": "text/xml" }).end(twiml(call, lines, `${publicUrl}/voice`));
    });
  };
}

async function main() {
  const need = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM", "MY_PHONE", "PUBLIC_URL"];
  const missing = need.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Set these first: ${missing.join(", ")}`);
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from, MY_PHONE: to } = process.env;
  if (!/^\+\d{8,15}$/.test(to)) throw new Error("MY_PHONE must be one number like +<country code><number>");
  const publicUrl = process.env.PUBLIC_URL.replace(/\/+$/, "");
  const port = Number(process.env.PORT || 3000);

  const server = createServer(createHandler({
    token, publicUrl, to, log: console.log,
    onEnd: (call) => {
      console.log(`Outcome: ${call.outcome}. Pretend actions run: ${call.executed.length}`);
      server.close();
      server.closeAllConnections();
    },
  }));
  await new Promise((ok, fail) => server.once("error", fail).listen(port, "127.0.0.1", ok));

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` },
    body: new URLSearchParams({ To: to, From: from, Url: `${publicUrl}/voice`, StatusCallback: `${publicUrl}/status`, Timeout: "30", TimeLimit: "180" }),
  });
  if (!response.ok) {
    server.close();
    throw new Error(`Twilio refused the call (${response.status}): ${(await response.json().catch(() => ({}))).message ?? "no detail"}`);
  }
  console.log("Ringing your phone…");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
