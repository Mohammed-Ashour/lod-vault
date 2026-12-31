# FSRS test vectors

`ts-fsrs-4.7.1-vectors.json` contains test vectors generated from the `ts-fsrs` library (v4.7.1)
using a one-off generator script. The vectors capture the library's scheduling outputs for known
input states so our FSRS implementation can be validated against the reference.

The generator script was removed during repo hygiene cleanup; the vectors are stable and do not
need regeneration unless the upstream `ts-fsrs` version changes.
