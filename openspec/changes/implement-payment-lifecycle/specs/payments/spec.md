## ADDED Requirements

### Requirement: Mock payment sessions and recovery

The system SHALL provide a local simulated gateway only in explicitly enabled demo or test deployments and SHALL recover recorded outcomes using reconciliation.

#### Scenario: Simulation result is delivered

- GIVEN an authenticated customer owns an active mock session
- WHEN the customer selects a demo outcome
- THEN the gateway records its result and sends a signed provider event
- AND the storefront reads the resulting status from the payment API.

#### Scenario: Delivery fails

- GIVEN a mock gateway outcome was persisted before delivery failed
- WHEN reconciliation reads the provider session
- THEN it processes the same identified event through the normal payment transaction.

### Requirement: Payment attempt isolation

The system SHALL permit at most one active mock payment attempt per order, maintain immutable attempt amounts and currencies, and persist state changes for audit.

#### Scenario: Retry follows a failed attempt

- GIVEN an unpaid order has a failed or canceled attempt and its deadline is still open
- WHEN the customer requests another attempt
- THEN the system returns a single active attempt retaining the original amount and currency.

#### Scenario: Terminal attempt receives a late event

- GIVEN an attempt is terminal or another attempt superseded it
- WHEN an otherwise valid callback arrives
- THEN the event is audited without reapplying business effects.

### Requirement: Verify event binding

The system SHALL verify a timestamped HMAC-SHA256 over the original webhook body and SHALL validate the payment reference, amount and currency before applying a provider event.

#### Scenario: Replayed or mismatched payment event

- GIVEN a stale signature or an event that mismatches the persisted payment
- WHEN the gateway calls the webhook
- THEN the system rejects the event without changing the payment or order.
