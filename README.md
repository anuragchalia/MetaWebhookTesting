# MetaWebhookTesting — WhatsApp Webhook Developer Toolkit

A small, dependency-free Node.js toolkit for developers who need to reproduce, inspect and troubleshoot WhatsApp Business Platform webhook events without sending actual WhatsApp messages or calling the Graph API.

It extends the original webhook receiver in this repository with local replay, structural validation, synthetic test fixtures, optional strict checking and raw-byte HMAC verification. The original callback route (`/`) remains available; `/webhook` is an equivalent alias.

## Quick start

Requires Node.js 22 or later. No package dependencies or Meta credentials are needed for the local simulation.

```sh
npm ci
npm test

# Terminal 1: local-only receiver with a simulated secret
VERIFY_TOKEN=local-token APP_SECRET=local-secret npm start

# Terminal 2: validate and replay a synthetic event
npm run toolkit -- list
npm run toolkit -- validate fixtures/text.json
APP_SECRET=local-secret npm run toolkit -- replay fixtures/text.json http://127.0.0.1:3000/webhook
```

Expected replay output: `Callback returned HTTP 200`. The receiver prints a timestamp and validation report with event counts, without dumping contact identifiers or message text.

To retrieve a fixture as JSON:

```sh
node cli.js sample ctwa > demo-event.json
```

Check the callback challenge:

```sh
curl 'http://127.0.0.1:3000/?hub.mode=subscribe&hub.verify_token=local-token&hub.challenge=12345'
```

Expected response: `12345`.

## Commands

| Command | Purpose |
| --- | --- |
| `node cli.js list` | List available sample events |
| `node cli.js sample <name>` | Emit sample JSON to stdout |
| `node cli.js validate <file>` | Return JSON diagnostics and counts; exit 1 for structural errors |
| `node cli.js replay <file> <url>` | POST the original validated JSON bytes to a callback; exit 1 on failure |
| `npm start` | Start local webhook receiver |
| `npm test` | Run automated unit and HTTP integration tests |

Replay signs the exact file bytes if `APP_SECRET` is set. It does not silently follow redirects and times out after 10 seconds. It accepts HTTPS destinations or loopback HTTP. Only replay to systems you own or have permission to test. Replay does not simulate Graph API requests or send messages to WhatsApp users.

## Synthetic fixtures

| File | Scenario |
| --- | --- |
| `text.json` | Incoming text |
| `button-reply.json` | Interactive button reply |
| `list-reply.json` | Interactive list reply |
| `template-button.json` | Template quick-reply button |
| `image.json` | Incoming media reference |
| `location.json` | Location message |
| `ctwa.json` | Click-to-WhatsApp ad referral attached to a message |
| `status-sent.json` | Sent status |
| `status-delivered.json` | Delivered status |
| `status-read.json` | Read status |
| `status-failed.json` | Failed delivery with synthetic error |
| `batch.json` | Multiple entries in one delivery |

All IDs, names, messages, locations and ad fields in these fixtures are synthetic examples. They are not recorded customer events. Fixtures have stable IDs and timestamps for reproducible tests; change them in your own local copy when testing duplicate handling.

## Receiver configuration

| Environment variable | Default | Behavior |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Bind address; unsigned mode cannot use a non-loopback host |
| `PORT` | `3000` | HTTP port |
| `VERIFY_TOKEN` | unset | Callback challenge token; unset tokens never pass verification |
| `APP_SECRET` | unset | Secret for HMAC-SHA256 signature verification |
| `ALLOW_UNSIGNED` | off | Set to `1` for explicit local unsigned experiments; a configured secret still enforces signatures |
| `STRICT_VALIDATION` | off | Set to `1` to return HTTP 422 for structural errors |
| `RAW_LOGS` | off | Set to `1` to enable original full payload logging; only use with synthetic data |

Endpoints: `GET /` and `GET /webhook` verify a subscription challenge; `POST /` and `POST /webhook` receive and validate events; `GET /health` checks liveness.

The receiver accepts JSON bodies up to 1 MiB. Authentication failures return 401, malformed JSON returns 400, oversized payloads return 413 and unsupported content types return 415. By default a structurally invalid but parseable and authenticated event is acknowledged with 200 and diagnostic errors are logged; strict mode is for integration tests.

### Using the validator as a library

```js
const { validate } = require('./lib/validate');
const report = validate(require('./fixtures/batch.json'));
console.log(report.counts); // { entries: 2, changes: 2, messages: 1, statuses: 1 }
```

Diagnostics contain JSON-like paths, messages, and separate errors and warnings. Unknown event fields and message subtypes produce warnings rather than claiming full coverage. A valid result means the checks implemented by this toolkit passed, not that Meta has officially validated the event.

## Scope and safety

- This is a development and debugging tool, not an official Meta product, a production gateway or a WhatsApp messaging sender.
- The schema checks are intentionally partial and forward-compatible. Calling, coexistence, account and template lifecycle events do not have specialised validation yet.
- No real Meta callbacks, credentials, or production environments are needed for the test suite.
- Do not expose unsigned mode through tunnels or proxies. Use HTTPS termination and configure a real App Secret if integrating with an actual callback.
- Keep secrets in environment variables; do not commit them. Avoid raw logs and never publish real customer identifiers, message contents or access tokens.
- No durable storage, queue, deduplication, deployment hardening or automatic retries are provided. Handle those separately for production workloads.

## References

- [Meta WhatsApp Business Platform documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
- [Meta Webhooks getting started and signature verification](https://developers.facebook.com/docs/graph-api/webhooks/getting-started)
- [Meta interactive messages documentation](https://developers.facebook.com/docs/whatsapp/guides/interactive-messages)

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md) for test and contribution guidance and [SECURITY.md](SECURITY.md) for sensitive issue reporting.

MIT — see [LICENSE](LICENSE). WhatsApp and Meta are trademarks of their respective owners. This is an independent community project.
