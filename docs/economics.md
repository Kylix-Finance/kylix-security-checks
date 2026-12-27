# How losses are calculated

**Status: no person outside the build team has confirmed these definitions.** They describe the replay only.

| Value | Definition |
| --- | --- |
| Gross shortfall | What lenders are owed, minus what can be recovered after costs. The pool's own buffer and reserves do not count as recovered. Never below zero |
| Remaining loss | Gross shortfall minus the buffer and reserves that are set aside for this loss. Never below zero |
| Unknown | Any missing amount makes every total that depends on it unknown. It is never shown as zero |

Losses are taken from the buffer first, then from protocol reserves, then from lenders. This is the order the contracts are designed to follow. `HUB-RESERVE-ORDER` only shows that a reserve is counted once. It does not test the whole order, and no scenario here runs the contracts. Buffer and reserves are bookkeeping amounts. They can grow from interest that borrowers still owe, so they are not always cash that a pool holds. What is counted as recovered must leave them out. Otherwise they are counted twice and the loss looks too small. Example: lenders are owed 100, 95 can be recovered of which 2 belong to the reserve. Recovered is 93, the gross shortfall is 7 and lenders lose 5. Amounts are whole numbers in the smallest unit of each asset. Each asset is calculated on its own. Totals in one currency are optional, and losses round up.

## One result checked by hand

`HUB-SETTLEMENT-DELAY`, with service back after 60 minutes:

1. Two loans of 65,000 are each backed by 100,000 of collateral. Lenders supplied 200,000, so 70,000 was never lent.
2. The collateral price falls from 1.00 to 0.60, so each loan's collateral is worth 60,000.
3. A liquidator receives 8% extra, so it pays 60,000 ÷ 1.08 = 55,555.6, rounded up to 55,556.
4. Lenders get back 70,000 + 2 × 55,556 = 181,112.
5. The loss is 200,000 − 181,112 = **18,888**.

These payments are rounded up to whole units. Without that the loss is about 18,889. The first liquidator has enough money for one loan only. The model adds a second one at minute 61. Without it the second loan stays unsettled and the loss is unknown.

With service back after 0, 5, 15 or 30 minutes, the model shows no shortfall at the end of its period: 183,750 is cash and 16,250 is debt that borrowers still owe. Without the second liquidator it would be 167,500 in cash and 32,500 in debt. The two loans are partly repaid, and 16,250 of debt is still open. The model counts that debt as recoverable because its collateral still covers the debt and the 8% that a liquidator receives. If it were not repaid later, lenders could still lose money.

This replay does not run the contracts.

## Limits

- These are models with synthetic balances. They are not losses that happened, and they do not predict how likely an event is.
- 18,888 of 200,000 is the largest shortfall in the liquidation example, not the largest possible loss. In `HUB-SAME-ASSET-DEPEG`, lenders lose a larger percentage of their value: 90% when USDC falls to $0.10.
- The price falls evenly over one hour. A sudden fall is not covered.
- Interest is zero in every scenario.
- The two price scenarios use the USDC limits read from Hub on 26 December 2026: at most 12 seconds old, 5 seconds apart, 36 seconds in the future and 0.5% different. DOT allows 2%. The model leaves out one more rule: when a price is older than the newest one Kylix accepted, Kylix also takes that newest price into account. This does not limit how far a newer price can move.
- In `HUB-SAME-ASSET-DEPEG`, `lenderValue` is in US dollars with six decimals. It counts what borrowers still owe.
- The number of tokens a lender is owed can stay the same while their dollar value falls. `HUB-SAME-ASSET-DEPEG` shows this for USDC.
