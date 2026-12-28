# Publishing a record on Hub

The approved publisher recorded both campaigns on Hub.

| Campaign | Scope block | Report block |
| --- | ---: | ---: |
| HUB-CHECK-1 | 24,921,908 | 24,922,697 |
| HUB-CHECK-2 | 24,965,534 | 24,966,018 |

Two records are needed for each campaign, in this order. `SCOPE` fixes the checks before the run. `REPORT` fixes the results after it. Each one is a `System.remark_with_event` transaction with this text:

```text
KYLIX-SEC-V1|SCOPE or REPORT|Hub genesis hash|campaign ID|SHA-256 digest
```

## What was checked on 23 December 2026

| Question | Result |
| --- | --- |
| Is the call available? | Yes, System call 7, in runtime 2007002 at block 24,770,307 |
| Size | At most 198 characters |
| Fee | A similar public transaction of 437 bytes paid 0.0023 DOT in block 24,769,626. Get a fresh estimate before signing |
| Can old records be read? | Yes. Two public RPCs returned the same blocks and events for blocks 1, 1,000,000 and 24,769,626 |
| Is a separate contract needed? | No |

Only a transaction signed directly by the approved publisher counts. A record sent through a multisig, a proxy or a batch is refused. The publisher is therefore a separate account that Kylix uses only for these records: `14TZ3jEydX9CBPKH54kE26GF82y3nXnx9umB1N14sjdwKNxi`. It counts from block 24,882,357. Kylix approved it on 26 December 2026.

## Handoff for the signer

`handoff()` in `src/anchor.mjs` prints the exact text and call bytes. It does not sign or send anything.

1. The release approver approves the publisher account, the campaign and the highest fee.
2. The signer uses a wallet that signs without a metadata hash. The verifier cannot check a signature made with one, and says so. Ledger devices always add it. The signer compares the call bytes in the wallet with the handoff, signs `SCOPE` and waits until it is final.
3. The release owner starts the assessment. The workflow reads its own start and end block.
4. After the results are approved for publication, the signer repeats step 2 for `REPORT`.
5. Before any retry, look for the earlier transaction first. A missing receipt stays pending.
