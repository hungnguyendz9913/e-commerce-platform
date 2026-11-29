## MODIFIED Requirements

### Requirement: Password recovery

The system SHALL support forgot and reset password. Password replacement SHALL compare the current password version and revoke existing sessions in the same database transaction.

#### Scenario: Forgot password avoids account enumeration

- GIVEN a user submits an email to forgot password
- WHEN the email is unknown or inactive
- THEN the system returns the same generic reset message used for known active users.

#### Scenario: Reset password

- GIVEN a valid password reset token is submitted with a valid new password
- WHEN the reset request is processed
- THEN the system updates the password hash
- AND revokes existing sessions for that user in the same transaction.

#### Scenario: The password version is stale

- GIVEN a reset token identifies a password version that is no longer current
- WHEN the password change reaches the conditional database update
- THEN the request receives the existing invalid token response
- AND the transaction leaves the password and sessions unchanged.
