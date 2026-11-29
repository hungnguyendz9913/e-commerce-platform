# ShopVN simulated payments

ShopVN can run a local demonstration payment gateway. It moves no money and collects no card numbers, banking credentials, or merchant credentials. A deployment enables it with `PAYMENT_MOCK_ENABLED=true` and a locally generated signing secret. The checkout displays COD when the simulator is disabled.

## Payment lifecycle

The order owns one payment deadline. Each attempt owns its sequence number, reference, amount, currency, and status history. An order can have several attempts with at most one active mock attempt. Legacy MoMo and VNPay checkout inputs select the simulator in demo mode. Historical placeholder attempts keep their original provider and remain visible in order history. They can be closed through normal order cancellation.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> PROCESSING: Provider records outcome
    PENDING --> SUCCEEDED: Verified success
    PENDING --> FAILED: Verified failure
    PENDING --> CANCELED: Verified or order cancellation
    PENDING --> EXPIRED: Timeout
    PROCESSING --> SUCCEEDED: Verified success
    PROCESSING --> FAILED: Verified failure
    PROCESSING --> CANCELED: Verified or order cancellation
    PROCESSING --> EXPIRED: Timeout
```

The four outcomes are terminal for an attempt. Retrying a failure or gateway cancellation creates the next attempt while the original 15-minute deadline is open. A retry preserves the cart snapshots, total, voucher, and stock reservation. Order cancellation or timeout closes the unpaid order and restores its inventory and voucher quota in a single transaction. Paid online orders can advance through fulfillment. A future refund workflow would handle compensation before cancellation.

## Checkout, gateway, and reconciliation

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as Checkout and payment API
    participant G as Mock provider
    participant D as PostgreSQL

    C->>A: Checkout with MOCK
    A->>D: Commit order, reservations and attempt
    A-->>C: Local gateway URL
    C->>G: Select demo outcome
    G->>D: Persist outcome and mark processing
    G->>A: Signed IPN
    A->>D: Lock order and commit receipt and result
    C->>A: Request payment status
    A-->>C: Committed status and retry eligibility
```

The simulator calls the same signature-verifying handler as the HTTP webhook. The signing format is HMAC-SHA256 over the UNIX timestamp in seconds, a dot, and the original UTF-8 JSON bytes. The API checks a five-minute timestamp window and compares the signature with `timingSafeEqual`. It binds the event to the persisted reference, exact two-decimal amount, currency, and attempt lifetime. The JSON response from the browser's return page does not determine payment status.

The worker polls every five seconds. It reads provider outcomes recorded independently of callback delivery, or expires reservations past their deadlines. It shares the same receipt and state transition logic as webhooks. Each write path locks the order before inspecting current payment state. The unique receipt ID prevents duplicate effects and the partial unique index enforces one active attempt. Transactions roll back receipts, order and payment state, charge records and reservation changes together.

| Concurrent operations | Result |
| --- | --- |
| Success and order cancellation | The first committed operation wins. A later success is audited when cancellation wins. A later cancellation is rejected when success wins. |
| Success and expiration | A recorded success before the deadline can settle an open order through reconciliation. An already expired order remains closed. A success timestamped after its attempt deadline is ignored. |
| Concurrent initiations or retries | Calls share the order lock and return the same active attempt. A stale retry request cannot open a new attempt after a later attempt has finished. |
| Duplicate and out-of-order callbacks | An exact duplicate gets an idempotent response. Other valid events targeting a terminal attempt are recorded as ignored. |
| Retry and a late event from an earlier attempt | The earlier attempt stays terminal. Its callback cannot modify the newer attempt or its order status. |
| Multiple workers | Each worker rechecks the order and receipt under the same database lock. Lost deliveries or rolled-back writes can be retried by a later tick. |

## Adding a provider

Implement the `PaymentProvider` interface for the provider's session creation, redirect, webhook verification, normalized events, status lookup, and expiration. Register it under a new provider key and select it explicitly at checkout. Keep provider references and event IDs namespaced. Integrate the remote provider's idempotency and retry guarantees before enabling it, and define an explicit recovery or refund process for an actual late capture.
