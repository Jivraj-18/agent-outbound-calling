// Run: node --test test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { IncidentCall, ProspectCall, newWorld, yesNo, isConfirm } from "./engine.js";

const talk = (call, lines) => lines.map((l) => call.hear(l)).at(-1);
const untouched = (c) => { assert.deepEqual(c.executed, []); assert.deepEqual(c.world, newWorld()); };

test("yes/no parsing refuses to guess", () => {
  for (const s of ["yes", "ok", "go ahead", "no problem, yes"]) assert.equal(yesNo(s), true, s);
  for (const s of ["no", "don't", "not now", "skip it"]) assert.equal(yesNo(s), false, s);
  for (const s of ["maybe", "yes but wait", "should we?", "no, go ahead", "why not", "banana", ""]) assert.equal(yesNo(s), null, s);
});

test("only explicit phrases confirm", () => {
  for (const s of ["confirm", "Yes, confirm.", "go ahead", "proceed please"]) assert.ok(isConfirm(s), s);
  for (const s of ["yes", "ok", "do not confirm", "don't go ahead", "confirm?? no", "i cannot confirm"]) assert.ok(!isConfirm(s), s);
});

test("the opening says who is calling, why and what to answer", () => {
  const opening = new IncidentCall().start().join(" ");
  for (const re of [/AI assistant/, /practice call/, /cannot pay/, /software update/, /undo that update\?/]) assert.match(opening, re);
});

test("one question, one check, then it acts", () => {
  const c = new IncidentCall();
  c.hear("yes");
  assert.equal(c.stage, "confirm");
  talk(c, ["yes", "why?"]);
  untouched(c);
  c.hear("confirm");
  assert.equal(c.outcome, "executed");
  assert.equal(c.executed.length, 1);
  assert.deepEqual(c.hear("confirm"), []);
});

test("every other ending changes nothing", () => {
  const cases = [
    [["no"], "declined"], [["yes", "no"], "cancelled"], [["cancel"], "cancelled"],
    [["I'm busy"], "unavailable"], [["wrong number"], "unavailable"], [["", "banana", "maybe"], "no_answer"],
  ];
  for (const [lines, outcome] of cases) {
    const c = new IncidentCall();
    talk(c, lines);
    assert.equal(c.outcome, outcome, lines.join("/"));
    untouched(c);
  }
  const c = new IncidentCall(); c.hear("yes"); c.hangUp(); assert.equal(c.outcome, "abandoned"); untouched(c);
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
