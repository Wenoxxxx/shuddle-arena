# Super-admin requirements status

Source: `context/FUNCTIONAL_REQUIREMENTS.md`, section 2. Integration Control (FR-06) intentionally untouched.

| Requirement | Status | Implementation / limitation |
| --- | --- | --- |
| FR01.01 | Existing | Session-based login/logout; active-account check in authentication middleware. |
| FR01.02–01.04 | Implemented (scoped) | `/api/admin/users` and audited account status/role changes. Admin cannot edit self or another superadmin. Staff promotion needs active facility assignment; organizer promotion remains invitation-only. Facility-scoped staff permissions still belong to owner invitation workflow. |
| FR01.05 | Implemented | Transactional `admin_audit` for account changes; audit page and endpoint. |
| FR02.01 | Implemented | Facility review queue in super-admin Courts page. |
| FR02.02 | Partial | Existing facility name, location, owner ID, and description visible. No submitted identity documents or business verification data in current schema. |
| FR02.03–02.05 | Implemented (facility-level) | Approve/reject/request corrections, owner in-app notification, current status and audited decision history. No separate identity-verification application workflow. |
| FR03.01–03.02 | Implemented | Staff assignment directory with linked venue, account status and facility permissions. |
| FR03.03 | Not implemented | Booking/check-in/payment records have no actor attribution to an individual staff account. Adding activity attribution requires updating operational write paths outside super-admin scope. |
| FR03.04 | Partial | Admin can record findings and oversight action in audit history. No separate staff misconduct intake or evidence workflow. |
| FR04.01 | Existing, limited | Facility issue and booking refund submission flows already exist; no general-purpose dispute intake for all users. |
| FR04.02 | Partial | Existing issue descriptions, refund reasons and references are shown. No evidence attachments or combined transaction detail page. |
| FR04.03–04.05 | Partial | Admin dispute queue, restricted status decisions, recorded reasons, in-app notifications to requester and venue owner, audited action history. No outbound email notifications or dedicated case history UI. |
| FR05.01 | Implemented | Live counts for users, facilities, courts, bookings, tournaments, paid payments. |
| FR05.02 | Implemented (recorded activity) | Reports filter bookings/payments by date and venue, payments by status. |
| FR05.03 | Partial | Daily booking and paid-payment trends. Venue utilization requires an operating-hours/available-slot denominator; not represented by current report. |
| FR05.04 | Implemented (CSV) | Authenticated CSV export of filtered recorded payments. No PDF/XLSX export. |

All added `/api/admin/*` routes require an active authenticated superadmin; changes to accounts, verification and disputes are persisted in MongoDB. Schema changes require database setup before use (`server/scripts/setup-db.js`).
