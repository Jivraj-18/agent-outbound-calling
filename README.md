# Nova calls you: agent-led outbound calling (initial demo)

**Try it in the browser:** https://jivraj-18.github.io/agent-outbound-calling/

## The call

1. Nova says it is an AI, that this is a practice call, and why it is calling: customers cannot pay, since the latest update.
2. One question: **should I undo that update?**
3. If yes, one check. Only "confirm" (phone: key **9**) does it. A second "yes" or key 1 does not.

"Why?", "repeat", "busy", "wrong number" and "cancel" also work. No, hang up, silence or unclear answers change nothing. The "undo" itself is always pretend.

The sales-call tab is unchanged.

## Real phone call

`phone.mjs` rings **one number, your own**, through [Twilio](https://www.twilio.com/docs/voice) and runs the same conversation. **It has not yet been run against Twilio: no real call has been placed.**

You need:
- Node 18.2 or newer.
- A Twilio account and a voice-capable Twilio number. A paid account is probably needed: Twilio's [trial notes](https://www.twilio.com/docs/usage/trials/try-out-voice) say trial outbound calls can only use Twilio's own templates.
- For India, a non-Indian Twilio number ([Twilio's India rules](https://www.twilio.com/en-us/guidelines/in/voice)), and international calling to India enabled in the account.
- A public HTTPS address that forwards to port 3000, for example `cloudflared tunnel --url http://localhost:3000`.

Then, in your own terminal (never commit these values):

```sh
export TWILIO_ACCOUNT_SID=...  TWILIO_AUTH_TOKEN=...
export TWILIO_FROM=+...        # your Twilio number
export MY_PHONE=+...           # your own phone, the only number it will ring
export PUBLIC_URL=https://...  # the tunnel address
node phone.mjs
```

It places one call, prints the transcript and outcome, and exits. Requests without a valid Twilio signature are refused. Twilio charges for the call.

## Tested and not tested

**Automated**, in [GitHub Actions](https://github.com/Jivraj-18/agent-outbound-calling/actions): conversation rules, the phone webhook with locally signed fake requests (`test.mjs`), and the page in headless Chrome (`ui-test.mjs`).

**Not tested:** a real call, speech recognition on a phone line, voicemail, the microphone, or a first-time person using it.

Before any real use beyond a test: verify who answered, keep a call log, add a backup contact, and for sales calls check consent and local calling rules.
