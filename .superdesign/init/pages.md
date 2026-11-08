# Page Dependency Trees

Trees follow local relative and `@/` imports recursively; external packages omitted. Key pages capped at 10.

## /
Entry: `app/src/pages/landing/Home.jsx`
Dependencies:
- app/src/pages/landing/Home.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/pages/landing/Services.jsx
    - app/src/components/ui/Button.jsx
  - app/src/pages/landing/About.jsx
    - app/src/components/ui/Button.jsx
  - app/src/components/landing/CourtMap.jsx
    - app/src/components/ui/Button.jsx
    - app/src/components/ui/card.jsx
      - app/src/lib/utils.js
    - app/src/components/ui/badge.jsx
      - app/src/lib/utils.js
    - app/src/components/landing/court-map.css
    - app/src/app/maps-config.js
    - app/src/lib/use-integration-status.js
      - app/src/lib/api.js

## /auth/login
Entry: `app/src/pages/auth/Login.jsx`
Dependencies:
- app/src/pages/auth/Login.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/input.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/label.jsx
    - app/src/lib/utils.js
  - app/src/lib/api.js
  - app/src/components/auth/AuthLayout.jsx
    - app/src/hooks/use-sidebar-theme.js
      - app/src/hooks/theme-view-transition.js
      - app/src/hooks/theme-storage.js
    - app/src/assets/sa-logo-transparent-white.svg
    - app/src/components/auth/auth.css
  - app/src/components/auth/GoogleAuthButton.jsx
    - app/src/components/ui/Button.jsx
    - app/src/components/ui/badge.jsx
      - app/src/lib/utils.js
    - app/src/lib/api.js
    - app/src/lib/use-integration-status.js
      - app/src/lib/api.js
  - app/src/components/auth/PasswordField.jsx
    - app/src/components/ui/Button.jsx
    - app/src/components/ui/input.jsx
    - app/src/components/ui/label.jsx
  - app/src/components/auth/RecaptchaCheckbox.jsx
    - app/src/lib/api.js

## /player/dashboard
Entry: `app/src/pages/player/Dashboard.jsx`
Dependencies:
- app/src/pages/player/Dashboard.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx
  - app/src/app/auth.jsx
    - app/src/lib/api.js
    - app/src/hooks/theme-storage.js

## /player/book
Entry: `app/src/pages/player/BookCourts.jsx`
Dependencies:
- app/src/pages/player/BookCourts.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/input.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/label.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/hooks/use-api-query.js
    - app/src/lib/api.js
  - app/src/lib/api.js

## /court-owner/dashboard
Entry: `app/src/pages/court-owner/Dashboard.jsx`
Dependencies:
- app/src/pages/court-owner/Dashboard.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx

## /court-owner/courts
Entry: `app/src/pages/court-owner/Courts.jsx`
Dependencies:
- app/src/pages/court-owner/Courts.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx

## /staff/dashboard
Entry: `app/src/pages/staff/Dashboard.jsx`
Dependencies:
- app/src/pages/staff/Dashboard.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx

## /organizer/dashboard
Entry: `app/src/pages/tournament-organizer/Dashboard.jsx`
Dependencies:
- app/src/pages/tournament-organizer/Dashboard.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx

## /superadmin/dashboard
Entry: `app/src/pages/superadmin/Dashboard.jsx`
Dependencies:
- app/src/pages/superadmin/Dashboard.jsx
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/skeleton.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/StatusPill.jsx
  - app/src/lib/api.js
  - app/src/lib/integrations.js

## /superadmin/users
Entry: `app/src/pages/superadmin/Users.jsx`
Dependencies:
- app/src/pages/superadmin/Users.jsx
  - app/src/components/ui/Button.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/checkbox.jsx
    - app/src/lib/utils.js
  - app/src/components/ui/FormSelect.jsx
    - app/src/components/ui/select.jsx
      - app/src/lib/utils.js
  - app/src/components/ui/card.jsx
    - app/src/lib/utils.js
  - app/src/components/dashboard/StatCard.jsx
    - app/src/components/ui/card.jsx
  - app/src/components/shared/Page.jsx
  - app/src/components/shared/PageHeader.jsx
  - app/src/components/shared/StatusPill.jsx
  - app/src/components/shared/DataTable.jsx
  - app/src/lib/api.js
