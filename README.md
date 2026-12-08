# Nova calls you: agent-led outbound calling (initial demo)

**Try it in the browser:** https://jivraj-18.github.io/agent-outbound-calling/

## The call

1. Nova says it is an AI, that this is a practice call, and why it is calling: customers cannot pay, since the latest update.
2. One question: **should I undo that update?**
3. If yes, one check. Only a clear confirmation does it. A first "yes" does not.

No, cancel, busy, wrong number or unclear answers change nothing. The "undo" itself is always pretend.

The browser page runs this with fixed rules (`engine.js`). The sales-call tab exists only in the browser.

## Real phone call

Nova places a **WhatsApp voice call** from its own phone and a live AI voice holds the conversation, following [`call-brief.txt`](call-brief.txt). There is no paid telephony service.

The calling tool belongs to Nova's own setup and is not part of this repository. It sends a WhatsApp heads-up, calls, tries a backup person if nobody answers, and only rings people on an allow-list kept by the owner:

```sh
python scripts/nova/call.py --to "<contact>" --to "<backup contact>" \
  --message "<heads-up text>" --brief-file call-brief.txt --max 180
```

The brief is instructions to a language model, not code. Unlike the browser version, nothing here technically enforces the wording or the confirmation step. That is acceptable only because the call changes nothing.

## Tested and not tested

**Automated**, in [GitHub Actions](https://github.com/Jivraj-18/agent-outbound-calling/actions): the browser conversation rules (`test.mjs`) and the page in headless Chrome (`ui-test.mjs`). These do not test the phone call or the brief.

**Real phone call:** see the test note below.

Before any real use beyond a test: verify who answered, keep a call log, enforce the confirmation in code, and for sales calls check consent and local calling rules.
