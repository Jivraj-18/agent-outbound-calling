// Conversation logic for both demo calls. No DOM, no network: the same code runs in the page and in tests.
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

/** true / false, or null when the answer is unclear. `verb` lets "roll it back" count as yes. */
export function yesNo(text, verb) {
  const t = norm(text).replace(/\bno (problem|worries)\b/g, "ok");
  if (!t || HEDGE.test(t) || QUESTION.test(t)) return null;
  if (NEG.test(t)) return AFFIRM.test(t) ? null : false;
  return AFFIRM.test(t) || (verb ? verb.test(t) : false) ? true : null;
}

/** Only these phrases run a plan. A bare "yes" or "ok" does not. */
export const isConfirm = (text) =>
  /^((yes|ok|okay) )?(confirm|confirmed|i confirm|go ahead|execute|proceed)( (the plan|it|that))?( please)?$/.test(norm(text));

/* ---------------- Scenario 1: incident escalation ---------------- */

export const INCIDENT = {
  summary: "Checkout is failing. About 38 percent of requests are erroring because the database connection pool is exhausted. It started two minutes after release v2.14 went out.",
  evidence: "The logs show pool timeouts at 50 of 50 connections, beginning right after the v2.14 deploy. The payment retry job is piling on more load. The release is the likely cause, but I have not proven it.",
};

const DECISIONS = {
  rollback: {
    ask: "Should I roll back checkout from v2.14 to v2.13?",
    verb: /\b(roll (it )?back|rollback|revert)\b/,
    line: (v) => (v ? "Roll back checkout to v2.13" : "Keep release v2.14 in place"),
  },
  pool: {
    ask: "As a stopgap, should I raise the connection pool from 50 to 100?",
    verb: /\b(raise|increase|bump|scale)\b/,
    line: (v) => (v ? "Raise the connection pool from 50 to 100" : "Leave the connection pool at 50"),
  },
  retry: {
    ask: "Should I pause the payment retry job to take load off the database?",
    verb: /\b(pause|stop (the |that )?(retry|job))/,
    line: (v) => (v ? "Pause the payment retry job" : "Leave the payment retry job running"),
  },
  status: {
    ask: "Should I post a degraded checkout notice on the status page?",
    verb: /\b(post|publish|notify)\b/,
    line: (v) => (v ? "Post a degraded checkout notice on the status page" : "Do not post on the status page"),
  },
  checkin: {
    ask: "Last one. When should I check back with you: 5, 15 or 30 minutes?",
    parse: (text) => {
      const t = norm(text).replace(/\bfive\b/, "5").replace(/\bfifteen\b/, "15").replace(/\bthirty\b|\bhalf an hour\b/, "30");
      const found = t.match(/\b\d+\b/g);
      return found && found.length === 1 && ["5", "15", "30"].includes(found[0]) ? Number(found[0]) : null;
    },
    line: (v) => `Check back with you in ${v} minutes`,
  },
};

export function newWorld() {
  return { release: "v2.14", pool: 50, retryJob: "running", statusPage: "All systems normal", errorRate: 38, checkIn: null };
}

export class IncidentCall {
  constructor(world = newWorld()) {
    this.world = world;
    this.answers = {};
    this.stage = "greet";
    this.executed = [];
    this.outcome = null;
  }
  get done() { return this.stage === "done"; }

  /** Which decisions apply depends on earlier answers: the pool stopgap only matters without a rollback. */
  keys() { return ["rollback", ...(this.answers.rollback === false ? ["pool"] : []), "retry", "status", "checkin"]; }
  plan() { return this.keys().filter((k) => k in this.answers).map((k) => ({ key: k, text: DECISIONS[k].line(this.answers[k]) })); }

  start() {
    return ["Hello, this is Nova, an AI agent watching your logs. I am calling about a production incident. Can you take it now?"];
  }

  hangUp() {
    if (this.done) return [];
    return this.#end("abandoned", "Call ended before confirmation. I have changed nothing.");
  }

  hear(text) {
    if (this.done) return [];
    const t = norm(text);
    if (!t) return ["I did not catch that."];
    if (ABORT.test(t)) return this.#end("cancelled", "Understood. I am stopping here and have changed nothing.");
    if (REPEAT.test(t)) return [this.#prompt()];
    if (QUESTION.test(t)) return [INCIDENT.evidence, this.#prompt()];

    if (this.stage === "greet") {
      const ready = yesNo(text, /\b(speaking|go on|tell me|listening)\b/);
      if (ready === false || /\b(busy|later)\b/.test(t))
        return this.#end("unavailable", "Okay. I will not change anything. This needs to go to your backup contact.");
      if (!ready) return ["Can you take this now? Yes or no."];
      this.stage = "decide";
      return [INCIDENT.summary, this.#prompt()];
    }
    if (this.stage === "decide") return this.#decide(text);
    if (this.stage === "which") return this.#reopen(t);

    // stage "confirm"
    if (isConfirm(text)) return this.#execute();
    if (/\b(change|edit|redo|actually)\b/.test(t)) return this.#reopen(t);
    return ["I have not run anything. Say \"confirm\" to run the plan, \"change\" and a step number to edit it, or \"cancel\"."];
  }

  #current() { return this.keys().find((k) => !(k in this.answers)); }

  #prompt() {
    if (this.stage === "greet") return "Can you take this now?";
    if (this.stage === "decide") return DECISIONS[this.#current()].ask;
    if (this.stage === "which") return "Which step number should I change?";
    return this.#readBack();
  }

  #decide(text) {
    const key = this.#current();
    const d = DECISIONS[key];
    const value = d.parse ? d.parse(text) : yesNo(text, d.verb);
    if (value === null) return [`I want to get this right. ${d.parse ? "Please say 5, 15 or 30." : d.ask + " Yes or no."}`];
    this.answers[key] = value;
    if (this.#current()) return [`Noted: ${d.line(value).toLowerCase()}.`, this.#prompt()];
    this.stage = "confirm";
    return [this.#readBack()];
  }

  #readBack() {
    const steps = this.plan().map((s, i) => `${i + 1}. ${s.text}.`).join(" ");
    return `Here is the plan. ${steps} Nothing has run yet. Say "confirm" to run it, or "change" and a step number.`;
  }

  #reopen(t) {
    const words = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    const n = Number(t.match(/\b[1-5]\b/)?.[0] ?? words[t.match(/\b(one|two|three|four|five)\b/)?.[0]]);
    const named = [["rollback", /roll|release|revert/], ["pool", /pool/], ["retry", /retry|job/], ["status", /status|notice/], ["checkin", /check|minutes|time/]]
      .find(([, re]) => re.test(t))?.[0];
    const key = this.plan()[n - 1]?.key ?? (named in this.answers ? named : null);
    if (!key) { this.stage = "which"; return [this.#prompt()]; }
    delete this.answers[key];
    if (key === "rollback") delete this.answers.pool;
    this.stage = "decide";
    return [this.#prompt()];
  }

  #execute() {
    const w = this.world, a = this.answers;
    if (a.rollback) { w.release = "v2.13"; this.executed.push("deploy.rollback checkout v2.13"); }
    if (a.pool) { w.pool = 100; this.executed.push("db.set_pool_size 100"); }
    if (a.retry) { w.retryJob = "paused"; this.executed.push("jobs.pause payment-retry"); }
    if (a.status) { w.statusPage = "Checkout degraded"; this.executed.push("statuspage.post checkout-degraded"); }
    w.checkIn = a.checkin;
    this.executed.push(`scheduler.check_in ${a.checkin}m`);
    w.errorRate = a.rollback ? 0.2 : a.pool ? (a.retry ? 6 : 11) : a.retry ? 24 : 38;
    const result = w.errorRate < 1 ? "Errors are back to normal." : `Errors are still at ${w.errorRate} percent, so this is not resolved.`;
    return this.#end("executed", `Confirmed. I ran the plan in the simulation. ${result} I will check back in ${a.checkin} minutes. Goodbye.`);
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
