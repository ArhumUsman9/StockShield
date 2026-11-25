---
name: StockShield Intelligence
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#434655'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#737686'
  outline-variant: '#c3c6d7'
  surface-tint: '#0053db'
  primary: '#004ac6'
  on-primary: '#ffffff'
  primary-container: '#2563eb'
  on-primary-container: '#eeefff'
  inverse-primary: '#b4c5ff'
  secondary: '#565e71'
  on-secondary: '#ffffff'
  secondary-container: '#dbe2f9'
  on-secondary-container: '#5c6477'
  tertiary: '#49556c'
  on-tertiary: '#ffffff'
  tertiary-container: '#616d86'
  on-tertiary-container: '#ebf0ff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dbe1ff'
  primary-fixed-dim: '#b4c5ff'
  on-primary-fixed: '#00174b'
  on-primary-fixed-variant: '#003ea8'
  secondary-fixed: '#dbe2f9'
  secondary-fixed-dim: '#bfc6dc'
  on-secondary-fixed: '#141b2c'
  on-secondary-fixed-variant: '#3f4759'
  tertiary-fixed: '#d7e3ff'
  tertiary-fixed-dim: '#bbc7e2'
  on-tertiary-fixed: '#0f1c30'
  on-tertiary-fixed-variant: '#3b475e'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
  surface-bg: '#F8FAFC'
  surface-card: '#FFFFFF'
  border-subtle: '#E2E8F0'
  border-strong: '#CBD5E1'
  status-success: '#16A34A'
  status-warning: '#F59E0B'
  status-danger: '#DC2626'
  status-critical: '#991B1B'
  status-info: '#2563EB'
  blue-light: '#EFF6FF'
typography:
  headline-xl:
    fontFamily: Inter
    fontSize: 30px
    fontWeight: '600'
    lineHeight: 38px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0em
  kpi-value:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.02em
  kpi-value-mobile:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0em
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
  tabular-data:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: 0em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 0.75rem
  margin: 1.5rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system embodies enterprise-grade operational resilience, surveillance-level accuracy, and clean analytical discipline. It bridges classical enterprise resource planning (ERP) with high-stakes telemetry and loss prevention dashboards.

The visual style is **Corporate / Modern** elevated by **Data-Dense Minimalism**:
- **Aesthetic Direction:** Utilitarian, crisp, and telemetry-focused. It avoids decorative gradients, illustrative fluff, or playful rounded shapes.
- **Hierarchy:** High information density with instant readability. Monospaced tabular numerals, tight border delineations, and low-saturation backgrounds ensure critical metrics emerge immediately.
- **Target Audience:** Inventory controllers, supply chain auditors, store general managers, and operational risk executives who require rapid decision-making without interface friction.
- **Emotional Impact:** Institutional trust, calm under discrepancy pressure, absolute audit readiness, and surgical precision.

## Colors

The palette leverages a deep command-console navy for structural persistence, a high-legibility enterprise blue for primary intents, and strict semantic tokens for inventory states and anomaly detection.

### Roles & Semantic Application
- **Primary Navy (`#101828`)**: Reserved for persistent global infrastructure including the primary navigation sidebar, terminal headers, and high-impact structural containers.
- **Secondary Navy (`#172338`)**: Applied to active states, selected tab treatments, and hover highlights within the dark sidebar context.
- **Primary Blue (`#2563EB`)**: Drives all forward user interactions, primary actions, active tabs, and telemetry focal nodes.
- **Surface Canvas (`#F8FAFC`) & Surface White (`#FFFFFF`)**: Establishes a bright, clinical, high-contrast workspace that keeps data tables, charts, and KPI clusters readable under prolonged use.
- **Neutral Border (`#E2E8F0`)**: Provides surgical separation between dense tabular cells, cards, and modal dividers.

### Anomaly & Expiry Status System
Status indicators must never rely on color alone; always pair color with text or iconography:
- **Critical (`#991B1B`)**: Expired batches, severe unresolved discrepancies, and unverified inventory shrinkage.
- **Danger (`#DC2626`)**: Zero stock alerts, unauthorized manual quantity overrides, and high-risk threshold breeches.
- **Warning (`#F59E0B`)**: Batches nearing expiration (within 15–30 days), approaching reorder levels, and pending investigation audits.
- **Success (`#16A34A`)**: Optimal stock velocity, verified physical stock count matches, and resolved investigations.
- **Information (`#2563EB`)**: Standard scheduled cycle counts and operational notices.
- **Muted Slate (`#64748B`)**: Secondary metadata, timestamps, table column descriptors, and inactive states.

## Typography

The type system is powered entirely by **Inter**, configured for high-density enterprise interfaces.

### Core Rules
- **Tabular Figures:** All numeric outputs, including stock quantities, batch dates, currencies, and SKUs, must enforce font-variant-numeric: tabular-nums (`tnum`). This guarantees vertical alignment across multi-row comparison tables.
- **Tracking & Proportion:** Headings utilize subtle negative tracking (`-0.01em` to `-0.02em`) to maintain tightness in limited dashboard real estate. Uppercase labels and status badges employ expanded letter spacing (`+0.04em`) to safeguard legibility at 11px and 12px.
- **Hierarchy Separation:** Operational metrics use bold weights (`700`) paired directly with muted slate micro-labels (`11px`, `600`) positioned either directly above or below to avoid ambiguity in fast-paced audit environments.

## Layout & Spacing

The design system implements a 12-column fluid grid system pinned to a fixed left-hand utility rail and a rigid top control strip.

### Structural Framework
- **Desktop (1280px+):** Fixed 260px Primary Navy navigation sidebar + fluid content canvas with 24px (`1.5rem`) outer margins and 24px (`1.5rem`) gutters. Content cards align on 12-column subdivisions (KPIs span 3 columns each; discrepancy feeds and telemetry charts span 8/4 or 6/6 splits).
- **Tablet (768px - 1279px):** Sidebar collapses to an icon-only 72px rail. Grid transitions to 8 columns with 16px gutters and 20px canvas margins. KPI cards adjust to a 2x2 or 4x2 matrix.
- **Mobile (<768px):** Navigation moves behind an off-canvas drawer accessed via the global header. Canvas margins drop to 16px (`1rem`) with an 8px (`0.5rem`) grid gap. Layout collapses to a single stacked column.

### Rhythm & Alignment
All card interiors, table paddings, and control bars operate on a strict 8px incremental baseline rhythm (`0.5rem` = 8px, `1rem` = 16px, `1.5rem` = 24px). Compact table rows maintain an exact 44px height profile to balance touch-safety with scanning density.

## Elevation & Depth

Visual hierarchy is achieved primarily through **low-contrast outlines** supplemented by **deliberate ambient shadows**, avoiding exaggerated floating planes.

### Hierarchy Tiers
- **Tier 0 (Canvas Surface):** Neutral background (`#F8FAFC`). Completely flat with zero elevation.
- **Tier 1 (Resting Cards & Table Containers):** Surface white (`#FFFFFF`) with a 1px solid border (`#E2E8F0`) and an ambient, low-profile shadow: `0 1px 2px 0 rgba(16, 24, 40, 0.04)`.
- **Tier 2 (Interactive Hover & Flyouts):** Slight uplift for actionable table rows, interactive KPI cards, and custom dropdown menus: `0 4px 6px -1px rgba(16, 24, 40, 0.08), 0 2px 4px -2px rgba(16, 24, 40, 0.04)`. Border shifts to `#CBD5E1`.
- **Tier 3 (Drawers & Slide-overs):** Used for Product Details and Loss Investigation breakdowns: `0 20px 25px -5px rgba(16, 24, 40, 0.1), 0 8px 10px -6px rgba(16, 24, 40, 0.04)` pinned against a semi-opaque backdrop (`rgba(16, 24, 40, 0.5)`).
- **Tier 4 (Critical Modals & Dialogs):** Centered floating modals with crisp separation: `0 25px 50px -12px rgba(16, 24, 40, 0.25)`.

## Shapes

The interface utilizes a **Soft (Level 1)** geometric silhouette. This reinforces an enterprise aesthetic rooted in precision engineering, data tables, and structural durability.

### Geometry Specifications
- **Controls & Form Elements:** Buttons, text inputs, search fields, and select dropdowns use `0.25rem` (4px) or `0.375rem` (6px) corner radiuses.
- **Cards & Data Grids:** Outer container boundaries enforce `0.5rem` (8px) radiuses (`rounded-lg`), cleanly framing interior tables with flush right-angled inner cells.
- **Pills & Status Badges:** Status tokens and category tags use a controlled `0.25rem` (4px) radius or full pill geometry (`9999px`) strictly limited to short, read-only status micro-badges to distinguish metadata from actionable buttons.

## Components

### Buttons
- **Primary:** Background `#2563EB`, text `#FFFFFF`, radius `6px`, font weight `500`. Hover state `#1D4ED8`. Active state `#1E40AF`. Focus ring `2px #2563EB` offset by `2px`.
- **Secondary / Outline:** Background `#FFFFFF`, border `1px solid #E2E8F0`, text `#101828`. Hover: `#F8FAFC` background with `#CBD5E1` border.
- **Destructive:** Background `#DC2626`, text `#FFFFFF`. Hover: `#B91C1C`.
- **Ghost:** Background transparent, text `#64748B`. Hover: `#F1F5F9`, text `#101828`.

### Status Badges & Chips
- Compact dimensions: Height `22px`, font size `11px`, weight `600`, letter spacing `0.04em`, uppercase.
- Structured pairing of light background tint + solid text:
  - **Safe/Normal:** `#DCFCE7` background, `#166534` text, border `1px solid #BBF7D0`.
  - **Warning:** `#FEF3C7` background, `#92400E` text, border `1px solid #FDE68A`.
  - **Danger:** `#FEE2E2` background, `#991B1B` text, border `1px solid #FECACA`.
  - **Critical:** `#7F1D1D` background, `#FEF2F2` text, border `1px solid #991B1B`.
  - **Info:** `#EFF6FF` background, `#1E40AF` text, border `1px solid #DBEAFE`.

### Data Tables
- **Header:** Background `#F8FAFC`, border-bottom `1px solid #E2E8F0`, typography `label-sm` (`#64748B`, 11px uppercase). Height `40px`.
- **Rows:** Background `#FFFFFF`, alternating hover state `#F8FAFC`. Subtle row dividers `1px solid #F1F5F9`. Row height `48px` for data density. Tabular figures enforced across all numerical cells.
- **Cell Padding:** `0.75rem 1rem` (12px vertical, 16px horizontal).

### KPI Analytics Cards
- Background `#FFFFFF`, border `1px solid #E2E8F0`, corner radius `8px`, padding `1.25rem`.
- Layout: 
  - Top row: Metric label (`13px`, `#64748B`) paired with a light slate or accent icon container (`32x32px`, radius `6px`).
  - Middle: Primary metric (`28px`, bold, `#101828`).
  - Bottom: Delta trend badge (+/- % comparison against historical period) using green or red micro-indicators with contextual baseline note (`"vs. last week"` in `#94A3B8`).

### Input Fields & Controls
- Height `38px`, background `#FFFFFF`, border `1px solid #CBD5E1`, radius `6px`, text `#101828`, placeholder `#94A3B8`.
- Focus state: Border `#2563EB`, box-shadow `0 0 0 1px #2563EB`.
- Search fields include a fixed leading `#94A3B8` magnifying glass icon with an optional keyboard shortcut badge (`⌘K`) right-aligned.

### Investigation & Anomaly Panels
- Dedicated high-visibility side drawer for Stock Loss Detection.
- Contains an audit timeline tracking event trigger, anomaly detection confidence level (worded as `"Variance Risk"` rather than presumptive culpability), recorded batch delta, and explicit authorized sign-off buttons (`Approve Adjustment`, `Escalate to Manager`, `Flag False Positive`).