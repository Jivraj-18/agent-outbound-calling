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
  // The phone version appends keypad hints; on the page, say which words to use.
  if (call instanceof IncidentCall && !call.done)
    lines = [...lines, call.stage === "confirm" ? "Say “confirm” to do it, or “cancel”." : "Just say yes or no."];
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
    : call.stage === "confirm" ? ["Confirm", "Cancel"]
    : ["Yes", "No", "Why are you calling me?"];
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
    ["Software running", w.version], ["Failing", w.failing],
    ["Done by Nova", c?.executed.join(", ") || "nothing"],
  ].flatMap(([k, v]) => [el("dt", k), el("dd", v)]));
}

$("start-incident").onclick = () => {
  reset();
  world = newWorld();
  renderIncident(null);
  ring(new IncidentCall(world));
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
