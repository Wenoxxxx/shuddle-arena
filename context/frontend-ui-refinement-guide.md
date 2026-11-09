# Frontend UI Refinement & Design Consistency Guide

## 0. Strict Scope: Design Refinement Only — Do Not Break Functionality

> **Non-negotiable requirement:** This task is a frontend visual and usability refinement only. Do not break, remove, rewrite, or unintentionally change any existing functionality.

The existing system's behavior is the source of truth. Improve how the application looks and feels while preserving how it works.

### What must remain unchanged

- Existing business logic, calculations, validation rules, and workflows.
- API endpoints, request and response formats, HTTP methods, and backend integration.
- Authentication, authorization, roles, permissions, and access restrictions.
- Database operations, data models, persistence behavior, and existing data.
- Routing, navigation destinations, URL parameters, and route guards.
- Form submission behavior, field names, values, validation, and error handling.
- Existing search, filtering, sorting, pagination, exports, uploads, and downloads.
- State management, event handlers, and component communication.
- Existing integrations, environment configuration, and third-party service behavior.

### Allowed changes

- Refine colors, saturation, contrast, typography, spacing, sizing, borders, radius, shadows, and visual hierarchy.
- Improve responsive layout without removing content or actions.
- Standardize existing controls using shadcn/ui while preserving their behavior and public interfaces.
- Repair clearly broken visual presentation, alignment, overflow, and accessibility issues.
- Improve loading, empty, success, and error-state presentation without changing the underlying operation or its meaning.
- Refactor presentation-only code when necessary, provided behavior remains identical.

### Prohibited changes

- Do not remove features, fields, buttons, links, menu items, table actions, or navigation items to simplify the UI.
- Do not replace real API data with mock data or hardcoded placeholders.
- Do not change backend code, database schemas, API contracts, or environment variables as part of this task.
- Do not change validation rules, permission checks, business rules, or workflow steps for visual convenience.
- Do not replace working event handlers with placeholder handlers or visual-only controls.
- Do not rename routes, form fields, state properties, API parameters, or exported functions unless a change is explicitly required and approved.
- Do not perform a broad rewrite of working pages or components just to make them look different.
- Do not introduce new dependencies when the existing stack can achieve the refinement.

### Safe implementation procedure

1. Inspect the current implementation and understand each component's behavior before editing it.
2. Identify the visual layer separately from application logic, state, and data flow.
3. Prefer changing design tokens, CSS, layout classes, and presentation wrappers over changing functional code.
4. If a shadcn/ui replacement is needed, preserve the existing props, values, callbacks, validation, accessibility behavior, and integration points.
5. Check every usage of a shared component before changing its API or default behavior.
6. Make small, focused changes and verify each affected workflow immediately.
7. If a requested visual improvement cannot be made safely without changing functionality, preserve the functionality and document the limitation instead of making a risky change.
8. Compare behavior before and after the refinement. Existing actions must produce the same outcomes.

### Required regression checks

Before considering the work complete, verify that:

- Users can still sign in and out using the existing authentication flow.
- Existing routes and navigation destinations still work.
- Forms still submit the same data and enforce the same validation.
- Existing CRUD operations still work and affect the correct records.
- Search, filters, sorting, pagination, and table actions still behave as before.
- Dialog confirmations, dropdown actions, tabs, and other interactive controls still work.
- Existing role-based access and permission restrictions remain enforced.
- Reports, exports, uploads, downloads, and integrations still work wherever present.
- No existing content, action, or workflow has been unintentionally removed.

If automated tests are available, run them. Also run the project's lint, type-check, and build commands. Manually test important workflows that automated tests do not cover.

**Acceptance rule:** A visual improvement is not successful if it causes a regression. When in doubt, preserve the existing behavior and make the design change more conservatively.

---

> **Purpose:** Audit, repair, and refine the frontend so the entire
> system feels cohesive, accessible, responsive, and production-ready.
> Use this guide as an implementation checklist for existing pages and
> components---not as a reason to redesign working features
> unnecessarily.

## 1. Goals

-   Fix UI components and interactions that are broken, inconsistent,
    inaccessible, or visually unfinished.
-   Establish one consistent design language across every page, feature,
    modal, form, table, and navigation element.
-   Improve color balance and saturation in both light and dark themes.
-   Prefer consistent, reusable **shadcn/ui** components over one-off
    implementations.
-   Preserve existing business logic, routes, permissions, API
    contracts, and user workflows.
-   Improve responsive behavior, loading states, empty states, and error
    feedback.

## 2. Audit Before Changing Anything

Inspect the existing application before making broad changes.

### Review every major area

-   [ ] Application shell, header, sidebar, navigation, and page
    containers
-   [ ] Dashboard and overview pages
-   [ ] Forms, validation, input controls, and filters
-   [ ] Tables, pagination, sorting, and row actions
-   [ ] Dialogs, confirmation prompts, drawers, and popovers
-   [ ] Dropdown menus, tabs, tooltips, and command menus
-   [ ] Cards, statistics, charts, and data visualizations
-   [ ] Toasts, alerts, badges, and status indicators
-   [ ] Authentication and account-related screens
-   [ ] Settings and administrative screens
-   [ ] Mobile, tablet, and desktop layouts

### Classify findings

For each issue, record:

  -----------------------------------------------------------------------
  Priority                Meaning                 Examples
  ----------------------- ----------------------- -----------------------
  P0 --- Critical         Blocks a core workflow  Submit button does
                          or causes data loss     nothing; destructive
                                                  action runs without
                                                  confirmation

  P1 --- High             Major usability or      Navigation broken; form
                          layout issue            unusable on mobile

  P2 --- Medium           Inconsistent or         Different button styles
                          confusing experience    for the same action

  P3 --- Polish           Minor visual refinement Slight spacing, icon
                                                  alignment, or
                                                  transition
                                                  inconsistency
  -----------------------------------------------------------------------

Do not assume a component is broken based only on appearance. Verify its
behavior, state, and expected user workflow.

## 3. Establish a Consistent Design System

Create or consolidate shared design tokens. Avoid scattering arbitrary
colors, spacing values, border radii, and shadows throughout page-level
components.

### Design-token principles

-   Use semantic tokens such as `background`, `foreground`, `card`,
    `muted`, `border`, `input`, `primary`, `secondary`, `accent`,
    `destructive`, and `ring`.
-   Define tokens once and consume them throughout the application.
-   Avoid hard-coded hex values in individual components unless they are
    part of a deliberate data-visualization palette.
-   Use the same token for the same meaning across all pages.
-   Ensure every semantic token has an intentional light and dark theme
    value.
-   Do not use color as the only way to communicate status; pair it with
    text, an icon, or another visual cue.

### Suggested semantic token roles

  -----------------------------------------------------------------------
  Token                               Intended use
  ----------------------------------- -----------------------------------
  `background`                        Main application canvas

  `foreground`                        Primary text on the main canvas

  `card` / `card-foreground`          Cards, panels, and elevated content

  `popover` / `popover-foreground`    Dropdowns, menus, and popovers

  `primary` / `primary-foreground`    Main actions and key emphasis

  `secondary` /                       Secondary actions and subdued
  `secondary-foreground`              surfaces

  `muted` / `muted-foreground`        Subtle surfaces and supporting text

  `accent` / `accent-foreground`      Hover, selected, and highlighted
                                      states

  `destructive` /                     Destructive actions and critical
  `destructive-foreground`            errors

  `border`                            Dividers, outlines, and component
                                      boundaries

  `input`                             Input borders and control
                                      boundaries

  `ring`                              Keyboard focus indicator
  -----------------------------------------------------------------------

## 4. Light and Dark Mode Color Refinement

The objective is a balanced interface---not maximum saturation or
maximum contrast everywhere.

### Light mode

-   Use a clean, slightly softened background instead of making every
    surface pure white.
-   Keep primary text dark and clearly readable.
-   Use muted text for metadata, hints, and secondary labels without
    making it too faint.
-   Reduce excessive saturation in large colored surfaces, banners, and
    cards.
-   Reserve strong brand colors for primary actions, active navigation,
    and important emphasis.
-   Use subtle borders and restrained shadows to separate surfaces.
-   Avoid using the primary brand color as the background for large
    areas unless the design specifically requires it.

### Dark mode

-   Prefer layered dark neutral surfaces over pure black for the entire
    application.
-   Keep text bright enough to read, but avoid making every label pure
    white.
-   Use borders and surface contrast to distinguish cards, sidebars,
    dialogs, and the main canvas.
-   Reduce the perceived intensity of saturated accent colors. Bright
    colors that look balanced in light mode can appear glaring in dark
    mode.
-   Check colored badges, charts, focus rings, and hover states
    independently.
-   Ensure disabled controls remain distinguishable without becoming
    invisible.

### Theme validation checklist

-   [ ] Text and background combinations remain readable.
-   [ ] Muted text is still legible.
-   [ ] Borders are visible but not visually dominant.
-   [ ] Primary buttons have readable text in both themes.
-   [ ] Hover, focus, active, selected, disabled, and destructive states
    are defined.
-   [ ] Charts and status colors remain distinguishable.
-   [ ] Dialogs, dropdowns, tooltips, and popovers use the correct theme
    surfaces.
-   [ ] Theme switching does not cause flashes, broken colors, or layout
    shifts.
-   [ ] Theme preference persists if the application already supports
    persistence.

Use WCAG contrast guidance as a baseline: aim for at least **4.5:1** for
normal text and **3:1** for large text and meaningful UI boundaries
where applicable. Verify actual rendered combinations rather than
judging colors by appearance alone.

## 5. Standardize on shadcn/ui

Use shadcn/ui as the shared component foundation. Reuse the existing
installed components and project conventions before adding new
dependencies or creating custom replacements.

### Component mapping

  -----------------------------------------------------------------------
  UI need                             Preferred component
  ----------------------------------- -----------------------------------
  Actions                             `Button`

  Text entry                          `Input`, `Textarea`

  Selection                           `Select`, `Checkbox`, `RadioGroup`,
                                      `Switch`

  Date selection                      `Calendar`, `Popover` (or the
                                      project's existing date picker)

  Navigation                          `Tabs`, `NavigationMenu`,
                                      `Breadcrumb`

  Menus                               `DropdownMenu`, `ContextMenu`

  Confirmation                        `AlertDialog`

  Dialog workflows                    `Dialog`

  Side panels                         `Sheet`

  Informational messages              `Alert`, `Sonner` / toast

  Labels and states                   `Badge`

  Content surfaces                    `Card`, `Separator`

  Data display                        `Table`

  Loading placeholders                `Skeleton`

  Help text                           `Tooltip`

  Searchable selection                `Command`, `Popover`

  Expandable content                  `Accordion`, `Collapsible`

  Progress                            `Progress`
  -----------------------------------------------------------------------

Component availability and names can vary by project version. Follow the
repository's installed shadcn/ui setup rather than copying APIs from a
different version.

### Component consistency rules

-   Use the same button variants and sizes for the same kinds of
    actions.
-   Use consistent input heights, label spacing, border treatment, and
    validation messages.
-   Keep dialog titles, descriptions, footer actions, and close behavior
    consistent.
-   Use consistent badge variants for equivalent statuses across the
    system.
-   Use the same table density, header treatment, row hover, and
    pagination pattern.
-   Keep icon size, stroke weight, and alignment consistent.
-   Avoid mixing multiple icon libraries without a clear reason.
-   Do not build a custom component when an existing shadcn/ui component
    already solves the problem.
-   Wrap or extend shadcn/ui components only when the application needs
    a reusable project-specific pattern.

## 6. Create Shared Application-Level Patterns

Build reusable patterns for repeated layouts and workflows. Keep
business logic separate from visual presentation where practical.

Recommended shared patterns:

-   `PageHeader` --- page title, description, breadcrumbs, and primary
    action
-   `PageContainer` --- consistent content width and page spacing
-   `SectionHeader` --- section title and optional supporting action
-   `DataTable` --- consistent table layout, empty state, loading state,
    and pagination
-   `FormField` --- label, control, hint, and validation message
-   `ConfirmDialog` --- reusable destructive-action confirmation
-   `StatusBadge` --- consistent status-to-variant mapping
-   `EmptyState` --- helpful message and next action when no data exists
-   `ErrorState` --- readable error message and retry action where
    possible
-   `LoadingState` --- consistent skeleton or progress presentation
-   `FilterToolbar` --- consistent search, filters, reset, and action
    placement

Do not over-generalize. A shared component should represent a real
repeated pattern and should remain configurable without becoming
difficult to understand.

## 6A. Skeleton Loading: Full-Component Coverage and Repair

Use shadcn/ui `Skeleton` (or the project's existing equivalent) for loading placeholders. Skeletons must represent the **entire component or content region**, not merely replace individual text values inside an otherwise empty or incomplete card.

### Fix existing skeleton implementations

Audit every existing skeleton/loading implementation before adding new ones. Some components may currently show skeleton effects only where values appear, while the card shell, header, icon, actions, chart area, or overall layout remains blank or jumps into place later.

When this happens, refine the skeleton so it mirrors the complete final component:

- **Statistic cards:** skeleton card container, icon/avatar area, label, main value, and supporting text or trend indicator.
- **Dashboard cards:** full card surface, header/title area, optional actions, content body, and footer where present.
- **Charts:** full chart card including title, legend, axes/plot region, and supporting labels—not just a placeholder over the chart's eventual values.
- **Tables:** preserve the table/card container, toolbar or heading where appropriate, column headers, and multiple placeholder rows with realistic cell widths.
- **Lists:** render the list container and several complete list-item placeholders, including avatar/icon, primary text, metadata, and trailing actions where applicable.
- **Forms:** preserve the form section/container and show placeholders for labels, controls, descriptions, and action buttons.
- **Detail pages:** show the page header and section/card structure as well as the fields inside each section.

### Implementation rules

1. Inspect the final loaded component first. Build its skeleton from the same structural layout so the placeholder and real content have matching dimensions and alignment.
2. Place skeletons at the component or content-region level. Do not skeletonize only the value text when the whole card or section is waiting for data.
3. Keep static elements visible only when they are genuinely available before the request completes. Do not leave empty card shells, blank gaps, or misplaced actions that make the page look partially broken.
4. Preserve the existing card surface, padding, border, radius, header layout, grid position, and responsive behavior during loading.
5. Use reusable skeleton variants for repeated patterns, but allow each variant to match its actual component structure. Avoid one generic rectangle for every loading state.
6. Keep loading state scoped to the component that is loading. Do not replace an entire page when only one card or section is fetching data.
7. When a component has multiple independent data sources, skeletonize only the regions waiting for those sources and keep already-loaded content stable.
8. Ensure the transition from skeleton to loaded content does not cause avoidable layout shifts, card resizing, or grid reflow.
9. Use subtle theme-aware neutral tokens in both light and dark modes. Avoid overly bright shimmer, high-contrast flashing, or excessive animation.
10. Respect `prefers-reduced-motion`. A static skeleton is acceptable when motion is reduced.
11. Do not add artificial delays, duplicate requests, alter caching, or change API/data-fetching behavior to accommodate skeletons.
12. Do not show skeletons for empty results or failed requests. Transition to the appropriate empty or error state.

### Skeleton audit checklist

- [ ] Every component with an asynchronous loading state has an intentional loading presentation.
- [ ] Existing skeletons have been checked for incomplete coverage.
- [ ] Cards show a full-card skeleton structure, not only skeletonized value text.
- [ ] Card headers, icons, content regions, and footers are represented where applicable.
- [ ] Tables, charts, lists, and forms have skeletons matching their full layouts.
- [ ] Skeleton and loaded states share consistent dimensions, spacing, and responsive behavior.
- [ ] Loading indicators are scoped to the correct component or section.
- [ ] No blank card shells, awkward empty spaces, or unnecessary layout shifts remain.
- [ ] Light mode and dark mode both render skeletons clearly but subtly.
- [ ] Reduced-motion preferences are respected.
- [ ] Loading, success, empty, and error transitions work correctly.

**Acceptance rule:** If the loaded UI is a card, the loading UI should look like that card in skeleton form—not like a few gray bars floating where its values will eventually appear.

## 7. Fix Component Functionality

A polished component must work correctly---not merely look correct.

### Interactive behavior

-   [ ] Buttons trigger the correct action.
-   [ ] Links navigate to the intended destination.
-   [ ] Dropdowns open, close, and select the correct item.
-   [ ] Dialogs and sheets open and close predictably.
-   [ ] Escape and outside-click behavior follow the component's
    expected conventions.
-   [ ] Tabs display the correct content and preserve expected state.
-   [ ] Search and filters update the displayed data correctly.
-   [ ] Pagination changes the correct page and does not lose required
    filters.
-   [ ] Form submission validates input and prevents accidental
    duplicate submissions.
-   [ ] Loading states prevent repeated actions where appropriate.
-   [ ] Destructive actions require clear confirmation.
-   [ ] Toasts and alerts communicate the actual result of an operation.

### Forms

-   Provide visible labels; do not rely on placeholders as labels.
-   Show required and optional fields clearly.
-   Display validation feedback beside the relevant field.
-   Preserve user input when a recoverable submission error occurs.
-   Disable or show progress on submit while a request is in progress.
-   Provide success and failure feedback.
-   Ensure keyboard navigation follows a logical order.

### Data tables

-   Keep column alignment and spacing consistent.
-   Make sorting indicators and active filters visible.
-   Provide loading, empty, and error states.
-   Ensure row actions are discoverable and keyboard accessible.
-   Prevent horizontal overflow from breaking the entire page; use a
    responsive table wrapper where necessary.
-   Confirm that pagination, filtering, and sorting work together
    correctly.

## 8. Layout, Spacing, and Typography

### Spacing

Use a consistent spacing scale rather than arbitrary values. Align page
gutters, card padding, form gaps, and section spacing across related
screens.

-   Keep page titles and content aligned to the same container.
-   Use consistent spacing between labels and controls.
-   Avoid cramped cards and excessive empty space.
-   Align buttons and actions consistently within headers and footers.
-   Use a predictable content width for forms and reading-heavy pages.

### Typography

-   Establish a clear hierarchy for page titles, section headings, body
    text, labels, and metadata.
-   Use the same font family and weight conventions throughout the
    system.
-   Avoid excessive font sizes and unnecessary bold text.
-   Keep line lengths comfortable for reading.
-   Ensure dense data screens remain readable without making every
    element oversized.

### Shape and elevation

-   Standardize border radius across cards, controls, menus, and
    dialogs.
-   Use shadows sparingly and consistently.
-   Prefer borders and surface contrast over heavy shadows.
-   Avoid mixing sharply rounded and square components without a
    deliberate design reason.

## 9. Responsive Design

Test the actual application at narrow, medium, and wide viewport sizes.

-   [ ] Navigation collapses or adapts cleanly on small screens.
-   [ ] Forms use available width without overflowing.
-   [ ] Dialogs fit within the viewport and remain usable.
-   [ ] Tables have an intentional mobile strategy.
-   [ ] Cards and dashboard grids reflow appropriately.
-   [ ] Buttons remain large enough to interact with comfortably.
-   [ ] Long text, identifiers, and filenames do not break layouts.
-   [ ] Sticky headers or footers do not cover important content.
-   [ ] No unintended horizontal page scrolling occurs.

Do not simply shrink desktop layouts. Reconsider the order, visibility,
and interaction pattern of content on smaller screens.

## 10. Accessibility and Usability

-   Use semantic HTML elements and appropriate ARIA attributes when
    needed.
-   Ensure every interactive element is keyboard accessible.
-   Provide visible focus indicators.
-   Give icon-only buttons accessible names.
-   Associate form labels and descriptions with their controls.
-   Maintain sufficient contrast in both themes.
-   Do not communicate success, warning, or error through color alone.
-   Respect reduced-motion preferences.
-   Use clear, action-oriented labels instead of vague text such as
    "Click here."
-   Ensure focus is managed correctly when dialogs and sheets open or
    close.

## 11. Motion and Micro-interactions

Use motion to clarify state changes, not to decorate every interaction.

-   Keep transitions subtle and consistent.
-   Provide clear hover, pressed, focus, and selected feedback.
-   Avoid excessive animation on tables, dashboards, and frequently
    updated data.
-   Respect `prefers-reduced-motion`.
-   Do not delay important actions with unnecessary animations.

## 12. Implementation Workflow

Follow this sequence to reduce regressions:

1.  **Inspect:** Review the existing routes, components, styles, theme
    setup, and dependencies.
2.  **Inventory:** Identify duplicate components, inconsistent tokens,
    broken interactions, and visual defects.
3.  **Prioritize:** Fix critical workflow issues before cosmetic
    details.
4.  **Tokens:** Consolidate semantic color, typography, spacing, radius,
    and shadow conventions.
5.  **Primitives:** Standardize shared shadcn/ui components and their
    variants.
6.  **Patterns:** Refine repeated page, form, table, dialog, and state
    patterns.
7.  **Pages:** Apply the shared system page by page.
8.  **Themes:** Validate light and dark mode on every major component
    type.
9.  **Responsive:** Test key viewport sizes and correct overflow or
    layout issues.
10. **Regression:** Re-test existing workflows, permissions, navigation,
    and data operations.
11. **Review:** Remove obsolete styles and duplicate implementations
    only after confirming they are unused.

### Suggested rollout order

  -----------------------------------------------------------------------
  Phase                   Scope                   Expected result
  ----------------------- ----------------------- -----------------------
  1                       Theme tokens and global Consistent visual
                          styles                  foundation

  2                       Buttons, inputs,        Consistent component
                          badges, and feedback    behavior

  3                       Navigation and          Consistent page
                          application shell       structure

  4                       Forms, tables, and      Reliable core workflows
                          dialogs                 

  5                       Dashboard and data      Cohesive data
                          visualization           presentation

  6                       Responsive and          Better usability across
                          accessibility pass      devices

  7                       Regression and cleanup  Stable, maintainable
                                                  frontend
  -----------------------------------------------------------------------

## 13. Quality Assurance

For every modified page or component, verify:

-   [ ] No console errors or avoidable warnings.
-   [ ] No broken imports, missing component dependencies, or invalid
    props.
-   [ ] No dead buttons, links, or placeholder interactions.
-   [ ] No unintended changes to API calls, business rules, or
    permissions.
-   [ ] Loading, empty, success, and error states are handled.
-   [ ] Light and dark themes both render correctly.
-   [ ] Responsive layouts work at common viewport widths.
-   [ ] Keyboard navigation and focus states work.
-   [ ] Existing tests pass; add or update tests for repaired behavior
    where appropriate.
-   [ ] No unnecessary dependency was introduced.
-   [ ] No duplicated CSS or conflicting component styles were added.

## 14. Guardrails for AI-Assisted Implementation

When using an AI coding assistant to perform this refinement:

1.  Inspect the codebase and identify the framework, styling system,
    shadcn/ui version, and existing conventions first.
2.  Reuse existing components and tokens. Do not replace the design
    system wholesale without evidence that it is necessary.
3.  Make changes in small, reviewable groups.
4.  Preserve all existing functionality, routes, permissions, API
    contracts, and data behavior.
5.  Do not invent features or replace real data with mock data.
6.  Do not hide broken functionality with visual workarounds.
7.  Do not introduce arbitrary colors, excessive gradients, unnecessary
    shadows, or inconsistent animation.
8.  Avoid broad global CSS changes that unintentionally affect unrelated
    pages.
9.  Check all usages before changing a shared component's API.
10. Run the available lint, type-check, build, and test commands after
    implementation.
11. Report what was fixed, what was visually standardized, what was
    tested, and any remaining issues.
12. If a behavior is unclear, inspect its usage and dependencies before
    changing it. Ask for clarification only when the intended behavior
    cannot be established from the codebase.

## 15. Definition of Done

The refinement is complete when:

-   The system has a recognizable and consistent design language across
    all routes.
-   Light and dark modes are balanced, readable, and visually coherent.
-   Repeated UI elements use consistent shadcn/ui components and
    variants.
-   Broken interactions and unfinished component states have been
    repaired.
-   Forms, tables, dialogs, and navigation behave consistently.
-   Responsive layouts work without unintended overflow.
-   Accessibility fundamentals are addressed.
-   Existing business logic and workflows remain intact.
-   The application passes its available build, lint, type-check, and
    test checks---or remaining failures are clearly documented.

------------------------------------------------------------------------

**Core principle:** Refine the system as one product. A page should not
feel like it was designed by a different team from the page beside it,
and a component should behave the same way wherever it appears.
