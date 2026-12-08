// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { IncidentCall, ProspectCall, newWorld, yesNo, isConfirm } from "./engine.js";

const talk = (call, lines) => lines.map((l) => call.hear(l)).at(-1);
const untouched = (c) => { assert.deepEqual(c.executed, []); assert.deepEqual(c.world, newWorld()); };
const toPlan = () => { const c = new IncidentCall(); talk(c, ["yes", "roll it back", "yes", "no", "15 minutes"]); return c; };

test("yes/no parsing refuses to guess", () => {
  for (const s of ["yes", "ok", "go ahead", "no problem, yes"]) assert.equal(yesNo(s), true, s);
  for (const s of ["no", "don't", "not now", "skip it"]) assert.equal(yesNo(s), false, s);
  for (const s of ["maybe", "yes but wait", "should we?", "no, go ahead", "why not", "banana", ""]) assert.equal(yesNo(s), null, s);
  assert.equal(yesNo("don't roll back", /roll back/), false);
});

test("only explicit phrases confirm", () => {
  for (const s of ["confirm", "Yes, confirm.", "go ahead", "proceed please"]) assert.ok(isConfirm(s), s);
  for (const s of ["yes", "ok", "do not confirm", "don't go ahead", "confirm?? no", "i cannot confirm", "go ahead and change 2"]) assert.ok(!isConfirm(s), s);
});

test("nothing runs before confirmation; confirm runs exactly the plan", () => {
  const c = toPlan();
  assert.equal(c.stage, "confirm");
  untouched(c);
  talk(c, ["yes", "ok", "what happened?", "don't confirm"]);
  untouched(c);
  c.hear("confirm");
  assert.deepEqual(c.executed, ["deploy.rollback checkout v2.13", "jobs.pause payment-retry", "scheduler.check_in 15m"]);
  assert.equal(c.world.statusPage, "All systems normal");
  assert.equal(c.world.errorRate, 0.2);
  assert.deepEqual(c.hear("confirm"), []);
  assert.equal(c.executed.length, 3);
});

test("declining rollback adds the pool decision and reports unresolved errors", () => {
  const c = new IncidentCall();
  const last = (talk(c, ["yes", "no", "yes", "no", "no", "five"]), c.hear("confirm"));
  assert.equal(c.world.pool, 100);
  assert.equal(c.world.release, "v2.14");
  assert.match(last[0], /not resolved/);
});

test("a step can be changed, and dependent answers are redone", () => {
  const c = toPlan();
  c.hear("change 1");
  talk(c, ["no"]);
  assert.equal(c.stage, "decide"); // pool question now applies
  c.hear("yes");
  assert.equal(c.stage, "confirm");
  assert.deepEqual(c.plan().map((s) => s.key), ["rollback", "pool", "retry", "status", "checkin"]);
  c.hear("change the status page");
  c.hear("yes");
  assert.equal(c.answers.status, true);
  untouched(c);
});

test("cancel, hang up, decline and busy leave the system untouched", () => {
  const a = toPlan(); a.hear("cancel"); assert.equal(a.outcome, "cancelled"); untouched(a);
  const b = toPlan(); b.hangUp(); assert.equal(b.outcome, "abandoned"); untouched(b);
  const c = new IncidentCall(); c.hear("I'm busy"); assert.equal(c.outcome, "unavailable"); untouched(c);
});

test("unclear check-in time is asked again", () => {
  const c = new IncidentCall();
  talk(c, ["yes", "yes", "yes", "yes", "5 or 15"]);
  assert.equal(c.stage, "decide");
});

test("prospect outcomes", () => {
  const run = (lines) => { const c = new ProspectCall(); talk(c, lines); return c.outcome; };
  assert.equal(run(["yes", "yes", "yes", "yes"]), "handoff");
  assert.equal(run(["yes", "yes", "no", "no"]), "follow_up");
  assert.equal(run(["yes", "no", "no"]), "not_a_fit");
  assert.equal(run(["no"]), "declined");
  assert.equal(run(["please don't call me again"]), "do_not_call");
  assert.equal(run(["yes", "stop calling me"]), "do_not_call");
  assert.equal(run(["I'm not interested"]), "not_interested");
  assert.equal(run(["call me next week"]), "callback");
  assert.equal(run(["can I talk to a real person"]), "handoff");
  assert.equal(run(["banana", "banana"]), "needs_review");
});

test("agent says it is an AI", () => {
  const c = new ProspectCall();
  assert.match(c.start()[0], /AI agent/);
  assert.match(c.hear("are you a robot?")[0], /AI agent, not a person/);
  assert.equal(c.done, false);
});
