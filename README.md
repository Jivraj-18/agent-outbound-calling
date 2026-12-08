# Nova calls you: agent-led outbound calling (initial demo)

**Try it:** https://jivraj-18.github.io/agent-outbound-calling/

A browser simulation of an agent that phones a person. No phone call is placed, no message is sent and no real system is touched.

## 1. Incident escalation

1. Press **Start log review**. Simulated logs scroll until checkout starts failing.
2. Nova "rings". Answer it.
3. Reply by typing, tapping a suggestion or using the microphone. Nova asks about rollback, the retry job, the status page and when to check back. Refuse the rollback and it also asks about a connection pool stopgap.
4. Nova reads the plan back. Say `change 2` to edit a step.
5. Only an explicit `confirm` (or `go ahead`, `proceed`, `execute`) runs it. A plain "yes" does not.

Cancel, hang up, decline or "I'm busy" leave the system unchanged. Unclear answers ("maybe", "yes but wait") are asked again.

## 2. Prospect call

Marketing fills in a short profile. Nova says it is an AI on a sales call, asks two qualifying questions, then ends in one of: `handoff`, `follow_up`, `callback`, `declined`, `not_interested`, `not_a_fit`, `do_not_call`, `needs_review`, `hung_up`. The result is logged on the page (it is lost on reload). The handoff is only a log entry; no person is connected.

## What was and was not tested

**Automated**, in [GitHub Actions](https://github.com/Jivraj-18/agent-outbound-calling/actions):
- `test.mjs`: conversation rules, including that nothing runs before confirmation, and the prospect outcomes.
- `ui-test.mjs`: one pass through each scenario in headless Chrome with typed replies, and a narrow-screen overflow check.

**Not tested:**
- Any real call or message, on WhatsApp, Telegram or a phone.
- Jivraj's WhatsApp ring prototype (`localhost:8787/ring`). This demo is **not connected** to it.
- Microphone recognition and spoken audio.
- A person using it by hand, or any browser other than headless Chrome.
- Real logs, real actions or a language model. Replies are matched by simple rules, so free-form speech will often be asked again.

## Next step towards a real call

`engine.js` has no browser dependencies: `start()` gives Nova's opening lines, `hear(text)` gives its replies and `hangUp()` ends safely. A bridge would ring Jivraj's own account through the existing prototype, pass transcribed speech to `hear` and speak the result. Two-way voice on that prototype needs testing first. Before real use: verify who answered, log every call, set a backup contact for unanswered calls, and for sales calls check consent and local calling rules.
