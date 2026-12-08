import { IncidentCall, ProspectCall, DEFAULT_PROFILE, newWorld } from "./engine.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text, className: cls || "" });

let call = null;      // active IncidentCall or ProspectCall
let ringing = null;   // call waiting to be answered
let timers = [];
let world = newWorld();
const records = [];
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

/* ---- phone ---- */
function speak(text) {
  if ($("voice").checked && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function bubble(text, who) {
  $("transcript").append(el("div", text, `msg ${who}`));
  $("transcript").scrollTop = $("transcript").scrollHeight;
}
function agentSays(lines) {
  for (const line of lines) { bubble(line, "agent"); speak(line); }
}
function controls(on) {
  for (const id of ["say", "send", "hangup"]) $(id).disabled = !on;
  $("mic").disabled = !on || !Recognition;
}

function reset() {
  timers.forEach(clearTimeout); timers = [];
  recognition?.abort();
  window.speechSynthesis?.cancel();
  call = ringing = null;
  $("transcript").replaceChildren(); $("chips").replaceChildren();
  $("ringing").hidden = true; $("status").textContent = "No call";
  controls(false);
}

function ring(next) {
  ringing = next;
  $("ringing").hidden = false;
  $("status").textContent = "Incoming call (simulated)";
  $("phone").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function respond(text) {
  if (!call || call.done || !text.trim()) return;
  window.speechSynthesis?.cancel();
  bubble(text.trim(), "human");
  agentSays(call.hear(text));
  refresh();
}

function refresh() {
  if (call instanceof IncidentCall) renderIncident(call);
  const chips = !call || call.done ? [] :
    call instanceof ProspectCall ? ["Yes", "No", "Are you a bot?", "Call me later", "Get me a human", "Don't call me again"]
    : call.stage === "confirm" ? ["Confirm", "Change 1", "Yes", "Cancel"]
    : ["Yes", "No", "Maybe", "What happened?", "5 minutes", "15 minutes"];
  $("chips").replaceChildren(...chips.map((c) => {
    const b = el("button", c); b.type = "button"; b.onclick = () => respond(c); return b;
  }));
  if (call?.done) {
    $("status").textContent = `Call ended: ${call.outcome.replace(/_/g, " ")}`;
    recognition?.abort();
    controls(false);
    if (call instanceof ProspectCall) {
      records.push(call.record());
      $("calllog").textContent = JSON.stringify(records, null, 2);
    }
  }
}

$("answer").onclick = () => {
  call = ringing; ringing = null;
  $("ringing").hidden = true;
  $("status").textContent = "On call with Nova (simulated)";
  controls(true);
  agentSays(call.start());
  refresh();
};
$("decline").onclick = () => {
  const declined = ringing;
  reset();
  $("status").textContent = "Declined. Nothing was changed.";
  if (declined instanceof ProspectCall) {
    declined.hangUp(); records.push(declined.record());
    $("calllog").textContent = JSON.stringify(records, null, 2);
  }
};
$("hangup").onclick = () => { if (call) { window.speechSynthesis?.cancel(); agentSays(call.hangUp()); refresh(); } };
$("reply").onsubmit = (e) => { e.preventDefault(); respond($("say").value); $("say").value = ""; };
$("voice").onchange = () => { if (!$("voice").checked) window.speechSynthesis?.cancel(); };

$("mic").onclick = () => {
  window.speechSynthesis?.cancel(); // so Nova does not hear itself
  recognition?.abort();
  recognition = new Recognition();
  recognition.lang = "en-IN";
  recognition.onresult = (e) => respond(e.results[0][0].transcript);
  recognition.onerror = (e) => { if (e.error !== "aborted") $("status").textContent = `Microphone problem (${e.error}). Type instead.`; };
  recognition.start();
};

/* ---- scenario 1 ---- */
function renderIncident(c) {
  const w = c ? c.world : world;
  $("world").replaceChildren(...[
    ["Release", w.release], ["Connection pool", w.pool], ["Retry job", w.retryJob],
    ["Status page", w.statusPage], ["Checkout error rate", `${w.errorRate}%`],
    ["Next check-in", w.checkIn ? `${w.checkIn} min` : "none"],
  ].flatMap(([k, v]) => [el("dt", k), el("dd", v)]));
  const plan = c?.plan() ?? [];
  $("plan").replaceChildren(...(plan.length ? plan.map((s) => el("li", s.text)) : [el("li", "Built from your answers during the call.", "muted")]));
  const run = c?.executed ?? [];
  $("audit").replaceChildren(...(run.length ? run.map((a) => el("li", `SIMULATED ${a}`)) : [el("li", "None. Nothing runs before you confirm.", "muted")]));
}

const LOGS = [
  "INFO  deploy     checkout v2.14 rolled out",
  "INFO  checkout   200 POST /pay 112ms",
  "INFO  checkout   200 POST /pay 131ms",
  "WARN  db         pool 44/50 connections in use",
  "WARN  retry-job  re-queueing 210 failed payments",
  "WARN  db         pool 50/50 connections in use",
  "ERROR checkout   500 POST /pay: timeout acquiring connection",
  "ERROR checkout   500 POST /pay: timeout acquiring connection",
  "ERROR monitor    checkout error rate 38% (threshold 5%)",
];

$("start-incident").onclick = () => {
  reset();
  world = newWorld();
  renderIncident(null);
  $("logs").textContent = "";
  $("status").textContent = "Nova is reviewing logs…";
  LOGS.forEach((line, i) => timers.push(setTimeout(() => {
    $("logs").textContent += `11:0${i}:12  ${line}\n`;
    $("logs").scrollTop = $("logs").scrollHeight;
    if (i === LOGS.length - 1) ring(new IncidentCall(world));
  }, 700 * (i + 1))));
};

/* ---- scenario 2 ---- */
for (const [k, v] of Object.entries(DEFAULT_PROFILE)) $("profile").elements[k].value = v;
$("profile").onsubmit = (e) => {
  e.preventDefault();
  reset();
  const data = new FormData($("profile"));
  const profile = Object.fromEntries(Object.entries(DEFAULT_PROFILE).map(([k, v]) => [k, data.get(k).trim() || v]));
  ring(new ProspectCall(profile));
};

for (const name of ["incident", "prospect"]) {
  $(`tab-${name}`).onclick = () => {
    reset();
    for (const other of ["incident", "prospect"]) {
      $(`${other}-view`).hidden = other !== name;
      $(`tab-${other}`).classList.toggle("on", other === name);
    }
  };
}
renderIncident(null);
