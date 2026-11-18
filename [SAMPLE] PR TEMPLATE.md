## Description

Adds staff booking-payment confirmation and improves member management, while fixing staff-role confirmation in Superadmin.

## Actual Changes

<!-- CI updates the generated block below with commits and changed files. -->
<!-- ci-summary:start -->
- Staff can record cash or confirm pending booking payments from Check-ins and Schedule using an in-app confirmation dialog.
- Payment confirmation writes a paid ledger entry and synchronizes booking status transactionally.
- Redesigned organizer requests and added 10-player pagination to the staff Members page.
- Staff role grants now use the OTP + admin PIN confirmation flow.
<!-- ci-summary:end -->

## How to Test

```bash
# Backend
cd server
npm ci
npm test
npm run lint

# Frontend
cd ../app
npm ci
npm test
npm run lint
npm run build
```

## Type

<!-- Tick exactly one change type. -->
- [x] feat
- [ ] fix
- [ ] docs
- [ ] style
- [ ] refactor
- [ ] perf
- [ ] test
- [ ] chore
- [ ] ci
- [ ] build
- [ ] revert
