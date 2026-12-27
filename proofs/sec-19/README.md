# When can I use the app again after a read fails?

The browser needs a deployment file and working Hub reads before it can show a verified block and enable a wallet. On 27 December 2026 we measured the [released browser build](../sec-22/README.md) in Chromium using saved Hub responses from block 24,458,994. The browser could not contact live services.

| Simulated interruption | Time from restoring replies to observing the block and enabled wallet |
| --- | ---: |
| Hub reads unavailable | 5.316 s |
| Contract storage read unavailable | 5.309 s |
| Deployment file temporarily unavailable | 5.307 s |
| Deployment file rate limited | 15.354 s |

Before restoration, the fixture wallet was disabled and the verified block was absent. Afterward the browser showed the expected block and enabled the wallet. No wallet calls were made. In the rate limit example, three initial file reads included requests from two charts. The next request came 15.028 seconds after the first, respecting a 12-second retry delay.

Separately, on 26 December the app service became active at 15:21:42 UTC. The operator recorded a successful public release check at 15:21:46 UTC. The four-second difference is the interval between two timestamps. It cannot establish how long users were offline.

## Repeat the comparison

Run `npm run sec-19` with Node 22.22.3 from the repository root. No account or key is needed. The command checks the [recorded observations](observations.json), compares the build identity with SEC-22 and rejects five changed copies. It requires recovery within the fixture's ten-second observation window, or twenty seconds for rate limiting. A premature retry or a different recovered block fails. Look for a last line beginning with `PASSED`.

This is partial evidence for SEC-19. The command relies on operator records and does not repeat the original browser experiment or measure a live outage. Each timing comes from one run. It provides no guarantee for another session, the price services, background workers or recovery of the full system. The signed report is unchanged. No human audited the code.
