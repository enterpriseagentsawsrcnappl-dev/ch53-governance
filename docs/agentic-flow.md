# Governed-action flow

This component has no model and no agent loop. Its one "flow" is the governed-action wrapper that
other components use around each action. The wrapper guarantees one record per action.

```mermaid
stateDiagram-v2
  state "Run action body" as Body
  state "Body sets denied" as Denied
  state "Record failure, error type only" as Fail
  state "Record success or denied" as Ok
  state "Raise AuditError 503" as Unrecorded
  [*] --> Body : governed enter, fresh event_id
  Body --> Denied : policy refuses, body skips the work
  Body --> Fail : exception in body
  Body --> Ok : body completes
  Denied --> Ok : record outcome denied
  Fail --> [*] : re-raise the original exception
  Ok --> [*] : record returned in state
  Ok --> Unrecorded : audit write failed after retries
  Unrecorded --> [*]
```

Rules the diagram encodes:

- A refused action never reaches the body's work, and it is still recorded as `denied`.
- A failed action is recorded as `failure` with the error type only. The message is not stored because it
  can contain personal data.
- An action whose record cannot be written raises, so it is never reported as successful.
