// gh exits with 1 for a rejected signature and for a network failure alike, so the text decides.
// Both lines were seen with gh 2.92.0. Anything else stays unknown.
export const rejected = stderr => /^Error: (verifying with issuer "|expected \w+ to be )/m.test(String(stderr))
