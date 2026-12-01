# Payments Specification

## Purpose

Define payment creation, status lookup, provider adapter behavior, verified webhooks, idempotency, and payment/order status synchronization.

## Requirements

### Requirement: Create payment

The system SHALL create the first simulated payment attempt with checkout, return a current active attempt to an authorized owner, and require the latest failed or canceled attempt ID for a retry.

#### Scenario: Create payment for own order

- GIVEN an authenticated customer owns an unpaid simulated order
- WHEN `POST /payments/create` is called
- THEN the system returns the active attempt if present
- AND otherwise creates a retry only for the identified latest eligible attempt within the checkout deadline.

### Requirement: Get payment status

The system SHALL allow an authenticated customer to read the status of their own payment attempt and the authoritative payment status of its order. Result pages SHALL present the order status prominently, preserve the selected attempt's status, and refresh backend-provided action eligibility as the order changes.

#### Scenario: Customer checks payment status

- GIVEN a payment belongs to the authenticated customer's order
- WHEN `GET /payments/{paymentId}/status` is called
- THEN the system returns attempt status, order payment status, and action eligibility without provider secrets.

#### Scenario: Customer revisits a failed attempt

- GIVEN a later attempt has started or paid the order
- WHEN the customer opens the failed attempt's result or leaves it open while the order changes
- THEN the result presents the current order payment status separately from the failed attempt
- AND the historical attempt does not offer actions that the backend disallows.

### Requirement: Payment provider adapter

The system SHALL isolate gateway-specific logic behind a payment provider adapter.

#### Scenario: Provider-specific payment creation

- GIVEN the configured provider is Stripe, PayPal, VNPay, MoMo, COD, or another approved provider
- WHEN payment creation is requested
- THEN the payment service delegates provider-specific behavior to the adapter.

### Requirement: Webhook signature verification

The system SHALL verify payment webhook signatures before processing provider events.

#### Scenario: Invalid webhook signature

- GIVEN a webhook request has an invalid or missing provider signature
- WHEN `POST /payments/webhook/{provider}` is called
- THEN the system rejects the request
- AND does not update payment or order status.

### Requirement: Webhook idempotency

The system SHALL process each external webhook event id at most once.

#### Scenario: Duplicate webhook event

- GIVEN a webhook event with the same provider external event id was already processed
- WHEN the duplicate webhook is received
- THEN the system returns a safe idempotent response
- AND does not apply payment/order state changes again.

### Requirement: Payment and order status updates

The system SHALL update verified payment and order statuses using the same transaction and record cases in which an event no longer applies.

#### Scenario: Payment succeeded webhook

- GIVEN a verified payment succeeded event is received for an active attempt within its lifetime
- WHEN the event is processed while the order remains open
- THEN the system marks the attempt succeeded
- AND updates the order payment status consistently.

#### Scenario: Expiration and success arrive concurrently

- GIVEN a verified success and expiration target the same active attempt
- WHEN the API processes both concurrently
- THEN the winning order transaction applies one outcome
- AND the losing event cannot settle a closed order or release the stock of a paid order.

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

### Requirement: Fair payment reconciliation

Each reconciliation worker SHALL process eligible orders in bounded batches and SHALL allow later eligible orders to progress even when earlier orders fail repeatedly. Failed orders SHALL remain eligible for retry. Reconciliation SHALL keep using transactional order locking for payment and reservation effects.

#### Scenario: A batch repeatedly fails

- GIVEN the first full batch of eligible orders fails reconciliation
- WHEN the worker processes subsequent batches
- THEN it visits later eligible orders and retries failed orders on a subsequent pass.

#### Scenario: Workers reconcile the same order

- GIVEN multiple workers see the same expired order
- WHEN they reconcile concurrently
- THEN stock and voucher reservations are released once.
