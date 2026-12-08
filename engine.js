// Conversation logic for both demo calls. No DOM, no network: the same code runs in the page and in tests.
// The real phone call does not use this file: the live voice follows call-brief.txt.
// Understanding is deliberately rule-based. Anything unclear is asked again, never guessed.

export const norm = (s) =>
  String(s).toLowerCase().replace(/[’']/g, "'").replace(/\bdon'?t\b/g, "do not").replace(/\bcan'?t\b/g, "cannot")
    .replace(/n't\b/g, " not").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

const ABORT = /^(please )?(stop|cancel|abort|hang up|bye|goodbye|end)( (the call|the plan|everything|now))?( please)?$/;
const REPEAT = /^(sorry |please )?(repeat|say (that|it) again|come again|pardon|what did you say)\b/;
const HEDGE = /\b(maybe|not sure|do not know|i guess|perhaps|hmm+|wait|hold on|but|unless|if|depends|why not)\b/;
const NEG = /\b(no|nope|nah|not|never|skip|leave|keep)\b/;
const AFFIRM = /\b(yes|yeah|yep|sure|ok|okay|go ahead|absolutely|correct)\b/;
const QUESTION = /^(what|why|how|when|who|which|where|should|is|are|was|did|does|can you (tell|explain))\b/;

/** true / false, or null when the answer is unclear. `verb` lets "undo it" count as yes. */
export function yesNo(text, verb) {
  const t = norm(text).replace(/\bno (problem|worries)\b/g, "ok");
  if (!t || HEDGE.test(t) || QUESTION.test(t)) return null;
  if (NEG.test(t)) return AFFIRM.test(t) ? null : false;
  return AFFIRM.test(t) || (verb ? verb.test(t) : false) ? true : null;
}

/** Only these phrases make a change. A bare "yes" or "ok" does not. */
export const isConfirm = (text) =>
  /^((yes|ok|okay) )?(confirm|confirmed|i confirm|go ahead|execute|proceed)( (the plan|it|that))?( please)?$/.test(norm(text));

/* ---------------- Scenario 1: something broke ---------------- */

export const INCIDENT = {
  hello: "Hi, this is Nova, an automated AI assistant. This is a practice call, so nothing real will change.",
  problem: "I am calling because customers cannot pay on your online shop. About 4 in every 10 payments are failing. It started just after the latest software update.",
  why: "I am Nova, an AI assistant. You are getting this call as the person who decides what to do when the shop breaks, in this practice story. Payments began failing two minutes after the update, so the update is the likely cause, but I am not certain. Undoing it puts the previous version back.",
  ask: "Should I undo that update?",
  check: "Just to check: I will undo the latest update. Nothing has changed yet. Should I do it now?",
};

export const newWorld = () => ({ version: "latest update", failing: "4 in 10 payments" });

export class IncidentCall {
  constructor(world = newWorld()) {
    this.world = world;
    this.stage = "ask"; // ask -> confirm -> done
    this.executed = [];
    this.outcome = null;
    this.unclear = 0;
  }
  get done() { return this.stage === "done"; }

  start() { return [INCIDENT.hello, INCIDENT.problem, INCIDENT.ask]; }

  hangUp() {
    if (this.done) return [];
    return this.#end("abandoned", "The call ended early. I have changed nothing.");
  }

  hear(text) {
    if (this.done) return [];
    const t = norm(text);
    if (ABORT.test(t)) return this.#end("cancelled", "Okay, I am stopping here. I have changed nothing. Goodbye.");
    if (/\b(wrong number|wrong person|busy|call (me )?(back|later)|not now)\b/.test(t))
      return this.#end("unavailable", "Sorry to bother you. I have changed nothing. Someone else needs to look at this. Goodbye.");
    if (REPEAT.test(t)) return [INCIDENT.problem, this.#prompt()];
    if (QUESTION.test(t)) return [INCIDENT.why, this.#prompt()];

    if (this.stage === "ask") {
      const yes = yesNo(text, /\b(undo|roll (it )?back|revert)\b/);
      if (yes === false)
        return this.#end("declined", "Okay, I will leave the update in place and change nothing. Payments are still failing, so please ask someone on your team to look now. Goodbye.");
      if (yes) { this.stage = "confirm"; this.unclear = 0; return [this.#prompt()]; }
    } else {
      if (isConfirm(text)) return this.#execute();
      if (yesNo(text) === false) return this.#end("cancelled", "Okay, I have changed nothing. Goodbye.");
    }
    if (++this.unclear >= 3)
      return this.#end("no_answer", "I could not get a clear answer, so I have changed nothing. Goodbye.");
    return [this.stage === "ask" ? "Sorry, I did not get that." : "I have not changed anything yet.", this.#prompt()];
  }

  #prompt() { return this.stage === "ask" ? INCIDENT.ask : INCIDENT.check; }

  #execute() {
    this.world.version = "previous version";
    this.world.failing = "none";
    this.executed.push("Undid the latest update (pretend)");
    return this.#end("executed", "Done, in this practice run. The previous version is back and payments are working again. Thank you, goodbye.");
  }

  #end(outcome, line) {
    this.stage = "done";
    this.outcome = outcome;
    return [line];
  }
}

/* ---------------- Scenario 2: outbound prospect call ---------------- */

export const DEFAULT_PROFILE = {
  name: "Priya (fictional)",
  company: "Northwind Retail (fictional)",
  role: "Head of Operations",
  product: "an assistant that watches store systems and phones the right person when something breaks",
  pain: "outages being noticed late",
};

const OPT_OUT = /\b((do not|stop|never) (call|calling|contact|contacting|phone|phoning|ring|ringing)|remove (me|my number)|unsubscribe|take me off)\b/;
const WANTS_HUMAN = /\b(human|real person|sales ?person|someone from your team|a colleague)\b/;
const IS_BOT = /\bare you (a |an )?(real|human|bot|robot|ai|person|machine|recording)/;

export class ProspectCall {
  constructor(profile = DEFAULT_PROFILE) {
    this.profile = profile;
    this.stage = "open";
    this.score = 0;
    this.notes = [];
    this.outcome = null;
    this.unclear = 0;
  }
  get done() { return this.stage === "done"; }

  start() {
    const p = this.profile;
    return [`Hi ${p.name.replace(/ \(.*\)/, "")}, this is Nova, an AI agent calling for our team. This is a sales call. May I take thirty seconds?`];
  }

  hangUp() { return this.done ? [] : this.#end("hung_up", "Call ended by the prospect."); }

  hear(text) {
    if (this.done) return [];
    const t = norm(text);
    if (!t) return ["I did not catch that."];
    this.notes.push(text.trim());
    if (OPT_OUT.test(t)) return this.#end("do_not_call", "Understood. I have marked you as do not call. Sorry for the interruption.");
    if (IS_BOT.test(t)) return ["I am an AI agent, not a person. I can bring in a colleague if you like.", this.#prompt()];
    if (/\bnot interested\b/.test(t) || ABORT.test(t)) return this.#end("not_interested", "No problem. Thank you for your time, goodbye.");
    if (WANTS_HUMAN.test(t) && !NEG.test(t)) return this.#end("handoff", "Of course. I am handing you to a colleague now.");
    if (/\b(busy|call (me )?(back|later)|another time|next week|tomorrow)\b/.test(t))
      return this.#end("callback", "Sure. I will log a callback request. Goodbye.");
    if (REPEAT.test(t)) return [this.#prompt()];
    if (/^(who|what|how much|why)\b/.test(t))
      return [`We offer ${this.profile.product}. I cannot quote prices; a colleague can.`, this.#prompt()];

    const yes = yesNo(text);
    if (yes === null) {
      if (++this.unclear >= 2) return this.#end("needs_review", "I do not want to guess. I will leave it with a colleague to review. Goodbye.");
      return [`Sorry, was that a yes or a no? ${this.#prompt()}`];
    }
    this.unclear = 0;
    if (this.stage === "open") {
      if (!yes) return this.#end("declined", "No problem. Goodbye.");
      this.stage = "pain";
    } else if (this.stage === "pain") {
      this.score += yes ? 1 : 0;
      this.stage = "timing";
    } else if (this.stage === "timing") {
      this.score += yes ? 1 : 0;
      if (!this.score) return this.#end("not_a_fit", "Thanks, it does not sound like a fit right now. Goodbye.");
      this.stage = "offer";
    } else {
      return yes
        ? this.#end("handoff", "Great. I am handing you to a colleague now.")
        : this.#end("follow_up", "Okay. I will note your interest without transferring you. Goodbye.");
    }
    return [this.#prompt()];
  }

  record() {
    const p = this.profile;
    return { prospect: p.name, company: p.company, role: p.role, outcome: this.outcome, interestScore: `${this.score}/2`, prospectSaid: this.notes };
  }

  #prompt() {
    const p = this.profile;
    return {
      open: "May I take thirty seconds?",
      pain: `We offer ${p.product}. Is ${p.pain} a problem for your team today?`,
      timing: "Are you looking to improve that in the next three months?",
      offer: "Would you like to speak with a colleague now?",
    }[this.stage];
  }

  #end(outcome, line) {
    this.stage = "done";
    this.outcome = outcome;
    return [line];
  }
}
