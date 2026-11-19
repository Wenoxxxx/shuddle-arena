# Collab System — Functional Requirements Specification

**Document Type:** Functional Requirements Specification (FRS)  
**System:** Collab — Sports Court Booking and Tournament Management System  
**Version:** 1.1 (Draft)  
**User Roles:** Super Admin, Court Owner, Staff, Player  

## 1. Introduction

### 1.1 Purpose
This document defines the functional requirements of Collab, a platform for sports court discovery and booking, venue operations, tournament participation, officiating, payments, and administration.

### 1.2 Scope
Collab supports four primary roles: **Super Admin**, **Court Owner**, **Staff**, and **Player**. Organizer, staff, and umpire access may be granted through the existing invitation workflow; these are contextual assignments rather than necessarily separate account types. Players may also receive officiating permissions to use umpire or referee functions. All features are subject to assigned permissions.

### 1.3 Requirement Convention
Each requirement is identified using its role and module code followed by a sequential number (for example, `P-FR02.01`). The term **shall** indicates a required system behavior. Features involving payment gateways, SMS, and external integrations are subject to service configuration.

---

## 2. Super Admin Functional Requirements

### S-A | FR-01: Identity & Access Management
- **S-A-FR01.01:** The system shall allow super administrators to sign in and sign out securely.
- **S-A-FR01.02:** The system shall allow super administrators to view and manage user accounts across the platform.
- **S-A-FR01.03:** The system shall allow super administrators to assign, modify, and revoke roles and permissions.
- **S-A-FR01.04:** The system shall allow super administrators to suspend, reactivate, or deactivate accounts with a recorded reason.
- **S-A-FR01.05:** The system shall record administrative account and permission changes in an audit log.

### S-A | FR-02: Account Verification & Management
- **S-A-FR02.01:** The system shall display pending court-owner verification applications.
- **S-A-FR02.02:** The system shall allow super administrators to review submitted business and identity verification details.
- **S-A-FR02.03:** The system shall allow super administrators to approve, reject, or request corrections to verification applications.
- **S-A-FR02.04:** The system shall notify applicants of verification decisions.
- **S-A-FR02.05:** The system shall maintain the status and history of verification applications.

### S-A | FR-03: Staff Oversight
- **S-A-FR03.01:** The system shall allow super administrators to view staff accounts and their associated court owners or venues.
- **S-A-FR03.02:** The system shall allow super administrators to review staff account status and assigned permissions.
- **S-A-FR03.03:** The system shall allow super administrators to review staff activities involving bookings, check-ins, and payment records.
- **S-A-FR03.04:** The system shall allow super administrators to investigate reported staff misconduct and record oversight actions.

### S-A | FR-04: Dispute Resolution
- **S-A-FR04.01:** The system shall allow authorized users to submit disputes concerning bookings, payments, or court services.
- **S-A-FR04.02:** The system shall display dispute details, supporting evidence, and related transaction records.
- **S-A-FR04.03:** The system shall allow super administrators to assign dispute statuses and record decisions.
- **S-A-FR04.04:** The system shall notify involved parties of dispute updates and resolutions.
- **S-A-FR04.05:** The system shall retain a history of dispute actions and outcomes.

### S-A | FR-05: Reporting & Analytics
- **S-A-FR05.01:** The system shall display platform-wide statistics for users, venues, bookings, and recorded payments.
- **S-A-FR05.02:** The system shall allow reports to be filtered by date range, venue, and transaction status.
- **S-A-FR05.03:** The system shall visualize booking activity, venue utilization, and revenue trends.
- **S-A-FR05.04:** The system shall allow authorized administrators to export reports in supported formats.

### S-A | FR-06: Integration Control
- **S-A-FR06.01:** The system shall provide a configuration interface for supported external services.
- **S-A-FR06.02:** The system shall allow authorized administrators to enable or disable supported integrations.
- **S-A-FR06.03:** The system shall display integration connection status and relevant errors.
- **S-A-FR06.04:** The system shall log integration configuration changes and failures.
- **S-A-FR06.05:** The system shall restrict access to sensitive integration credentials.

---

## 3. Court Owner Functional Requirements

### C-O | FR-01: Identity & Access Management
- **C-O-FR01.01:** The system shall allow court owners to register, sign in, and sign out.
- **C-O-FR01.02:** The system shall allow court owners to manage their account and business profile information.
- **C-O-FR01.03:** The system shall allow court owners to reset or update their account credentials.
- **C-O-FR01.04:** The system shall restrict court owners to the venues and resources they own or are authorized to manage.

### C-O | FR-02: Court Listing & Profile Management
- **C-O-FR02.01:** The system shall allow verified court owners to create, update, and manage court listings.
- **C-O-FR02.02:** The system shall allow owners to provide court names, locations, descriptions, sports supported, amenities, and images.
- **C-O-FR02.03:** The system shall allow owners to configure operating hours, rental prices, and available booking slots.
- **C-O-FR02.04:** The system shall allow owners to temporarily mark courts unavailable for maintenance or closure.
- **C-O-FR02.05:** The system shall display the publication and availability status of each listing.

### C-O | FR-03: Booking Management
- **C-O-FR03.01:** The system shall allow court owners to view reservations for their courts.
- **C-O-FR03.02:** The system shall allow owners to approve, reject, or cancel bookings when applicable to the booking policy.
- **C-O-FR03.03:** The system shall prevent overlapping confirmed reservations for the same court and time slot.
- **C-O-FR03.04:** The system shall display booking details, customer information, and payment status to authorized owners.
- **C-O-FR03.05:** The system shall allow owners to view daily, weekly, and monthly booking schedules.

### C-O | FR-04: Staff Account Management
- **C-O-FR04.01:** The system shall allow court owners to create or invite staff accounts for their venues.
- **C-O-FR04.02:** The system shall allow owners to assign staff to specific venues and permitted operations.
- **C-O-FR04.03:** The system shall allow owners to update staff permissions or deactivate staff access.
- **C-O-FR04.04:** The system shall display staff activity records relevant to the owner's venues.

### C-O | FR-05: Court Ratings & Reviews
- **C-O-FR05.01:** The system shall allow court owners to view customer ratings and reviews for their courts.
- **C-O-FR05.02:** The system shall calculate and display aggregate court ratings from eligible reviews.
- **C-O-FR05.03:** The system shall allow owners to respond to reviews.
- **C-O-FR05.04:** The system shall allow owners to report reviews that may violate platform policies.

### C-O | FR-06: Revenue & Analytics
- **C-O-FR06.01:** The system shall display revenue based on recorded payments associated with the owner's venues.
- **C-O-FR06.02:** The system shall display booking counts, cancellations, and court utilization statistics.
- **C-O-FR06.03:** The system shall allow owners to filter revenue and activity data by date and court.
- **C-O-FR06.04:** The system shall allow owners to export booking and revenue reports.

---

## 4. Staff Functional Requirements

### S | FR-01: Identity & Access Management
- **S-FR01.01:** The system shall allow authorized staff to sign in and sign out.
- **S-FR01.02:** The system shall allow staff to view and update permitted profile information.
- **S-FR01.03:** The system shall restrict staff operations to their assigned venues and permissions.

### S | FR-02: Front Desk & Check-in
- **S-FR02.01:** The system shall allow staff to search for bookings by reference number, customer, date, or court.
- **S-FR02.02:** The system shall display booking details and check-in eligibility.
- **S-FR02.03:** The system shall allow staff to mark eligible bookings as checked in.
- **S-FR02.04:** The system shall record the time and staff account responsible for each check-in.
- **S-FR02.05:** The system shall prevent duplicate check-ins for the same booking.

### S | FR-03: Manual Booking & Walk-ins
- **S-FR03.01:** The system shall allow authorized staff to create bookings for walk-in customers.
- **S-FR03.02:** The system shall display available courts and time slots before manual booking confirmation.
- **S-FR03.03:** The system shall prevent manual bookings that conflict with existing confirmed reservations.
- **S-FR03.04:** The system shall record customer details, selected court, schedule, and booking source.
- **S-FR03.05:** The system shall generate a booking reference for each successful manual reservation.

### S | FR-04: Payment Logging
- **S-FR04.01:** The system shall allow authorized staff to record payments received for bookings.
- **S-FR04.02:** The system shall record payment amount, method, date, booking reference, and recording staff member.
- **S-FR04.03:** The system shall display outstanding balances and recorded payment status.
- **S-FR04.04:** The system shall prevent duplicate payment entries and retain corrections in an audit history.
- **S-FR04.05:** The system shall distinguish manually recorded payments from payments verified through an integrated payment provider.

### S | FR-05: Booking Support
- **S-FR05.01:** The system shall allow staff to locate and review customer booking requests.
- **S-FR05.02:** The system shall allow authorized staff to assist with booking modifications and cancellations according to venue policies.
- **S-FR05.03:** The system shall notify affected customers when their booking status or schedule changes.
- **S-FR05.04:** The system shall record staff-assisted booking changes for accountability.

---

## 5. Player Functional Requirements

### P | FR-01: Identity & Access Management
- **P-FR01.01:** The system shall allow players to register, sign in, and sign out.
- **P-FR01.02:** The system shall allow players to verify their account using a supported verification method.
- **P-FR01.03:** The system shall allow players to recover account access and update account credentials.
- **P-FR01.04:** The system shall allow players to edit permitted personal and profile information.

### P | FR-02: Court Discovery & Booking
- **P-FR02.01:** The system shall allow players to browse and search published court listings.
- **P-FR02.02:** The system shall allow players to filter courts by location, sport, price, and availability.
- **P-FR02.03:** The system shall display court descriptions, amenities, photos, ratings, prices, and available time slots.
- **P-FR02.04:** The system shall allow players to select a court, date, and time slot and submit a booking.
- **P-FR02.05:** The system shall check slot availability before confirming a reservation.
- **P-FR02.06:** The system shall display booking totals and applicable charges before confirmation.
- **P-FR02.07:** The system shall provide a booking reference and confirmation status.

### P | FR-03: Booking Management
- **P-FR03.01:** The system shall allow players to view upcoming, completed, and canceled bookings.
- **P-FR03.02:** The system shall allow players to request cancellation or rescheduling subject to venue policies.
- **P-FR03.03:** The system shall display booking status, payment status, and relevant booking details.
- **P-FR03.04:** The system shall notify players when booking requests are approved, rejected, canceled, or modified.

### P | FR-04: Tournament Participation
- **P-FR04.01:** The system shall allow players to browse available tournaments and view event details.
- **P-FR04.02:** The system shall display tournament eligibility requirements, registration deadlines, rules, and schedules.
- **P-FR04.03:** The system shall allow eligible players to register for tournaments.
- **P-FR04.04:** The system shall allow players to view their registration status, fixtures, and tournament results.
- **P-FR04.05:** The system shall prevent duplicate registrations and registrations after the configured deadline.

### P | FR-05: Officiating Access
- **P-FR05.01:** The system shall allow eligible players to request or receive officiating privileges.
- **P-FR05.02:** The system shall restrict officiating tools to users granted the corresponding permissions.
- **P-FR05.03:** The system shall display officiating assignments, roles, and match schedules.
- **P-FR05.04:** The system shall allow authorized administrators or organizers to grant or revoke officiating access.

### P | FR-06: Umpire Dashboard
- **P-FR06.01:** The system shall provide authorized umpires with a dashboard of assigned matches.
- **P-FR06.02:** The system shall display match participants, venue, schedule, and match status.
- **P-FR06.03:** The system shall allow authorized umpires to enter and update scores for assigned matches.
- **P-FR06.04:** The system shall allow authorized umpires to submit match results for confirmation.
- **P-FR06.05:** The system shall record umpire score changes and result submissions.

### P | FR-07: Referee Dashboard
- **P-FR07.01:** The system shall provide authorized referees with a dashboard of assigned matches.
- **P-FR07.02:** The system shall display match details, participants, schedule, and relevant rules.
- **P-FR07.03:** The system shall allow authorized referees to record match events, decisions, and penalties as applicable to the sport.
- **P-FR07.04:** The system shall allow authorized referees to submit or confirm match outcomes according to the configured workflow.
- **P-FR07.05:** The system shall maintain an audit trail of referee actions.

### P | FR-08: Match Experience
- **P-FR08.01:** The system shall allow players to view scheduled and completed matches in which they participate.
- **P-FR08.02:** The system shall display match opponents, venues, schedules, scores, and results where available.
- **P-FR08.03:** The system shall update match status and results when authorized officials submit changes.
- **P-FR08.04:** The system shall notify participating players of relevant match updates.

### P | FR-09: Profile & Match History
- **P-FR09.01:** The system shall allow players to view and update their profile information.
- **P-FR09.02:** The system shall display the player's completed matches and recorded results.
- **P-FR09.03:** The system shall display available participation statistics derived from match records.
- **P-FR09.04:** The system shall allow players to view their tournament participation history.

### P | FR-10: Court Ratings & Reviews
- **P-FR10.01:** The system shall allow players to submit ratings and reviews for eligible completed court bookings.
- **P-FR10.02:** The system shall display ratings and reviews associated with court listings.
- **P-FR10.03:** The system shall prevent duplicate reviews for the same eligible booking unless review editing is permitted.
- **P-FR10.04:** The system shall allow players to report inappropriate reviews.

### P | FR-11: Notifications & Communication
- **P-FR11.01:** The system shall notify players of booking confirmations, cancellations, and schedule changes.
- **P-FR11.02:** The system shall notify registered participants of relevant tournament and match updates.
- **P-FR11.03:** The system shall display in-app notifications with read and unread states.
- **P-FR11.04:** The system shall allow players to view relevant messages or announcements from authorized venue staff or tournament organizers.
- **P-FR11.05:** The system shall allow players to configure supported notification preferences.

---

## 6. Shared Invitation and Role Assignment (Existing Feature)

**Implementation status:** Existing invitation capability, to be verified against the requirements below. The organizer, staff, and umpire invitation flows should share a common mechanism; their authorized actions remain different.

- **FR-INV-01:** The system shall allow authorized users to invite another user to a designated context (such as a venue or tournament) and assign an eligible role: organizer, staff, or umpire.
- **FR-INV-02:** The system shall verify that the inviter is authorized to grant the selected role in the selected context.
- **FR-INV-03:** The system shall allow invitees to accept or decline invitations.
- **FR-INV-04:** The system shall activate the assigned role and context-specific permissions only after a valid invitation is accepted.
- **FR-INV-05:** The system shall display invitation status, including pending, accepted, declined, revoked, and expired where expiration is supported.
- **FR-INV-06:** The system shall allow authorized inviters to revoke pending invitations and remove previously granted contextual assignments.
- **FR-INV-07:** The system shall prevent duplicate active invitations for the same user, role, and context.
- **FR-INV-08:** The system shall record the inviter, invitee, assigned role, context, timestamps, and changes in an audit trail.
- **FR-INV-09:** The system shall support multiple contextual assignments on one account, provided they do not violate access rules.
- **FR-INV-10:** The system shall ensure that organizer, staff, and umpire permissions are independently enforced even when their invitation workflow is shared.

**Role boundaries (proposed; validate with the team):** Organizers manage authorized tournament activities; staff manage assigned venue operations; umpires officiate assigned matches. Receiving an invitation does not automatically grant platform-wide administrator permissions.

---

## 7. Cross-Role Business Rules

- **BR-01 — Role-Based Authorization:** The system shall enforce permission checks on both the user interface and server-side endpoints.
- **BR-02 — Venue Ownership:** Court owners and their staff shall access only venues and records they are authorized to manage.
- **BR-03 — Booking Conflict Prevention:** The system shall atomically prevent two confirmed bookings from occupying the same court and time interval.
- **BR-04 — Booking Lifecycle:** Bookings shall follow defined statuses, such as pending, confirmed, checked-in, completed, canceled, or rejected, with permitted transitions enforced.
- **BR-05 — Payment Integrity:** Payment records shall remain traceable to a booking and an authorized recording source; recording cash payment shall not imply payment-gateway verification.
- **BR-06 — Review Eligibility:** Reviews shall be associated with eligible completed bookings.
- **BR-07 — Officiating Authorization:** Umpire and referee dashboards shall require explicit officiating permissions beyond an ordinary player account.
- **BR-08 — Auditability:** Changes to permissions, bookings, payments, disputes, and official match results shall be attributable to an actor and timestamp.
- **BR-09 — Notifications:** Relevant parties shall be notified of important booking, dispute, and tournament status changes through configured channels.
- **BR-10 — Data Visibility:** Personal and financial data shall be shown only to users whose roles and relationships authorize access.

## 8. Requirements Summary

| Role | Modules | Detailed Requirements |
|---|---:|---:|
| Super Admin | 6 | 28 |
| Court Owner | 6 | 26 |
| Staff | 5 | 22 |
| Player | 11 | 51 |
| Shared Invitation & Role Assignment | 1 | 10 |
| **Total** | **29** | **137** |

## 9. Scope Clarifications for the Development Team

The screenshots define module headings but do not specify every workflow. The detailed behaviors above are a **proposed baseline**, not a confirmed record of existing implementation. Before development, confirm:

1. Whether bookings require owner approval or are automatically confirmed after successful payment.
2. Whether payments are logged manually, processed online, or both.
3. Which users may send organizer, staff, and umpire invitations, and the venue/tournament scope of each invitation.
4. Whether referee assignments use the same invitation flow as umpire assignments, and which organizer permissions are already implemented.
5. Which notification providers, payment gateways, map services, and report export formats will be supported.
6. The venue's policies for cancellations, rescheduling, refunds, and no-shows.

**Recommended next artifact:** Convert these requirements into a traceability matrix containing priority, acceptance criteria, assigned developer, implementation status, and test case ID.
