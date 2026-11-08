## Description

Expands integration management and improves authentication, scheduling, and reporting across the app.

Superadmins can now configure Google OAuth, Brevo, reCAPTCHA, and Cal.com credentials at runtime, restore environment defaults, and review integration changes. Authentication gains reCAPTCHA protection, six-digit password-recovery codes delivered through Brevo, reusable password fields, and a simplified two-step player signup flow. Bookings can synchronize creation, rescheduling, and cancellation with Cal.com, while staff and court owners can view calendar events. Role-specific reports now use a shared PDF generator with summaries, tables, pagination, and consistent formatting.

These changes centralize integration configuration, reduce duplicate UI and reporting logic, and make authentication and scheduling workflows easier to use and maintain.

## Actual Changes

<!-- CI updates the generated block below with commits and changed files. -->
<!-- ci-summary:start -->
### Commits

- chore: removed the player/owner option and optimized the style for login and signup pages
- style: auth pages

### Changed files

| File | Status | Additions | Deletions |
| --- | --- | ---: | ---: |
| `.gitignore` | modified | +1 | -0 |
| `app/src/components/auth/AuthLayout.jsx` | modified | +0 | -1 |
| `app/src/components/auth/AuthLayout.test.jsx` | modified | +2 | -5 |
| `app/src/components/auth/PasswordField.jsx` | added | +65 | -0 |
| `app/src/components/auth/RecaptchaCheckbox.jsx` | modified | +19 | -21 |
| `app/src/components/auth/RecaptchaCheckbox.test.jsx` | added | +50 | -0 |
| `app/src/components/auth/auth.css` | modified | +132 | -43 |
| `app/src/pages/auth/ForgotPassword.jsx` | modified | +80 | -11 |
| `app/src/pages/auth/Login.jsx` | modified | +14 | -57 |
| `app/src/pages/auth/Login.test.jsx` | modified | +1 | -6 |
| `app/src/pages/auth/ResetPassword.jsx` | modified | +30 | -8 |
| `app/src/pages/auth/SignUp.jsx` | modified | +246 | -376 |
| `app/src/pages/auth/SignUp.test.jsx` | modified | +58 | -33 |
| `app/src/pages/superadmin/Settings.jsx` | modified | +1 | -1 |
| `server/.env.example` | modified | +3 | -3 |
| `server/src/middleware/recaptcha.js` | modified | +1 | -1 |
| **Total (16 files)** |  | **+703** | **-566** |


### CI verification

- [ ] Backend: `cd server && npm test && npm run lint`
- [ ] Frontend: `cd app && npm test && npm run lint && npm run build`
- [ ] PR description, change type, and code-standards checklist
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

Manual verification:

1. Sign in as a superadmin and open **Settings**. Customize and restore Google OAuth, Brevo, reCAPTCHA, and Cal.com credentials; toggle each integration and confirm secrets remain masked and changes appear in the audit history.
2. Complete player signup, Google signup, login/logout, and password recovery. Verify the two-step signup flow, password visibility and validation, terms consent, reCAPTCHA behavior when enabled, and the single-use six-digit reset code.
3. With Cal.com configured, create, reschedule, and cancel a booking. Verify the linked Cal.com booking and synchronization status, then check facility schedules and calendar events as staff and as a court owner.
4. Export reports as staff, a court owner, a tournament organizer, and a superadmin. Verify summary values, table contents, empty states, filenames, and layout across multiple pages.

Local verification on `feat/auth` against `main`:

- Backend: 43/45 tests passed. The legacy password-link test returned 503 instead of 200, and the direct Cal.com booking test returned 400 instead of 201.
- Frontend: 73/74 tests passed. `RecaptchaCheckbox` did not render the expected accessible custom checkbox in its test.
- Backend and frontend lint passed; frontend production build passed.

## Type

<!-- Select exactly one change type. -->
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

## Checklist

- [x] Tests were added or updated, or this change does not need tests (explain above).
- [ ] Relevant tests passed locally. (Frontend: 73/74; failure documented above. Backend: 43/45; failures documented above.)
- [x] Relevant lint checks passed.
- [x] Build passed when the changed surface has a build.
- [x] I reviewed `CODE_STANDARDS.md` and this change follows it.


<!-- This is an auto-generated comment: release notes by coderabbit.ai -->

<!-- coderabbit-ai-generated:v1 -->

## Summary by CodeRabbit

* **New Features**
  * Sign-up now uses a two-step flow with progress indicators, back navigation, password strength and mismatch feedback, and a success state with a sign-in link.
  * Password fields across sign-in and password recovery support show/hide controls.
  * Password recovery uses six-digit code entry with paste support and clearer password mismatch feedback.
* **Changes**
  * New accounts are assigned the player role; role selection is no longer part of sign-up.
  * The remember-me option has been removed from sign-in.

<sub>Note: Your high-level summary instructions were not applied because this feature is currently available only on Essentials plans or higher.</sub>

<!-- end of auto-generated comment: release notes by coderabbit.ai -->

