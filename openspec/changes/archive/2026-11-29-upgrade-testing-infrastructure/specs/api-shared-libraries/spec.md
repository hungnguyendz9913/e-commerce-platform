## ADDED Requirements

### Requirement: Compiled transaction dependency injection

The database workspace library SHALL emit Nest constructor dependency metadata for its compiled providers.

#### Scenario: A compiled API route starts a transaction

- GIVEN a running Nest API that consumes the compiled database workspace library
- WHEN checkout, product management, or address management invokes the transaction provider
- THEN Nest supplies the Prisma database service and the provider starts the configured transaction.

### Requirement: Serializable transaction retries

The database transaction provider SHALL retry serialization conflicts within its existing bounded retry budget.

#### Scenario: PostgreSQL aborts a transaction at commit

- GIVEN a serializable transaction is rejected with PostgreSQL serialization failure
- WHEN Prisma exposes the conflict through the PostgreSQL adapter error
- THEN the provider starts a fresh transaction within the retry budget
- AND reports unrelated failures immediately.
