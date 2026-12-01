# Riehle Family Hub 3.0 — Full Audit Notes

**Audit date:** 2026-12-01  
**Repository:** `crowrulesentertainment-oss/riehle`  
**Release area:** `/v2/` (existing routes retained)

## Front-end findings and fixes

| Area | Finding | 3.0 action |
|---|---|---|
| Dashboard counts | The loader was gated on `#dashboard-root`, which was absent from `hub.html`; all four stat elements could remain at their placeholders. | Boot now invokes the loader when any dashboard stat element exists. |
| Dashboard refresh | No user-triggered refresh control was exposed. | Added a refresh action and exported the existing loader through `window.RiehleV2`. |
| Announcements | Query errors were rendered as an empty announcement list. | Query failures now display an explicit error state. |
| Navigation | Global navigation omitted several frequently used workspaces. | Simplified primary navigation and kept the complete module directory on the home dashboard. |
| Home experience | The dashboard was a long list of uniform cards and did not surface live context or key actions. | Rebuilt as a responsive command center with weather/time, live stats, grouped launch cards, announcements, activity and invitation controls. |
| Offline/PWA cache | The service worker cache key was still v2, allowing stale app assets to persist. | Cache key bumped to v3 and installed start URL points to the private hub. |
| Routes | The 29 page links on the redesigned home page were compared with the repository's page directory. | No missing linked page files found. |

## Connected Supabase audit

The connected project is the existing Riehle Family project. The database was inspected read-only for this release.

- The connected project exposes 98 public tables; all 98 were reported with Row Level Security enabled.
- All 73 distinct table names referenced by the current module registry exist in the connected database. Eight tables appear in more than one module definition, which is consistent with the app exposing separate views/forms over shared records and should be kept intentional.
- Security advisor: leaked-password protection is disabled. Enable it in Supabase Auth password/security settings.
- Security advisor: `public.lookup_family_exhibit_share(text)` is executable by `anon` and marked SECURITY DEFINER. Its inspected body validates a 64-character lowercase hex token hash, checks revocation/expiry/view limits, only returns published exhibits, and increments the view counter. This appears to implement intentional bearer-token public exhibit access; do not revoke it without first deciding whether public exhibit sharing should continue.
- Performance advisor: 111 foreign-key index findings, 35 multiple-permissive-policy findings, and one duplicate-index finding. These need a deliberate database review; dropping policies or indexes automatically risks changing authorization behavior or query performance.

## Security and data-preservation decisions

- No service-role key was introduced into browser code.
- No database schema, user account, family record, RLS policy, storage bucket or Edge Function was changed.
- Existing Auth and RLS remain authoritative.
- Adult-only finance and care controls remain governed by existing page logic and database policies.

## Verification performed

- JavaScript parser check passed for `v2/js/app.js`.
- Dashboard loader condition and manual refresh export were confirmed in source.
- All 29 home-dashboard page links matched files in `v2/pages/`.
- GitHub Pages deployment was not confirmed by the available check-run status at audit time; verify the live site after Pages publishes the latest `main` commit.


## Phase 3.0B — module page audit and upgrade

**Completed:** 2026-12-01

Seven priority workspaces were reviewed and upgraded: planner, meals, groceries, journal, heritage, memories and administration.

- Replaced generic/repeated hero headings with module-specific page titles, descriptions and purpose statements.
- Added consistent 3.0 module page framing, related-workspace shortcuts and a shared theme selector.
- Added responsive layout and accessible active-page navigation styling.
- Planner now has clearer framing for personal reminders and the shared family schedule.
- Meal planning now clearly introduces the weekly meal and assigned-cook workflow.
- Grocery center highlights shared list workflow; the existing purchased/unpurchased action and RLS-protected update path were preserved.
- Journal privacy choices are emphasized; existing private/family visibility values were preserved without changing journal policies.
- Heritage tree now surfaces counts for recorded people, generations, spouse links and connected people. Spouses remain paired; child names are shown under the parent/couple. Relationship cycles are flagged for review rather than silently treated as reliable genealogy.
- Memories archive now has a clearer preservation-oriented workspace; existing photo/video/audio upload and signed playback behavior was retained.
- Administration page now has a client-side role gate for recognized owner/admin roles. This is a user-interface guard only; database RLS remains the actual security boundary.
- No table definitions, records, storage buckets, policies, or user accounts were changed.

### Phase 3.0B verification

- `v2/js/app.js` and `v2/js/modules.js` both passed JavaScript parser checks.
- All seven pages contain their dynamic page title and description targets, module sidebar and one theme selector.
- No duplicate HTML IDs were detected on those seven pages.
- Confirmed the admin UI gate and family-tree summary/cycle-review logic are present in source.
- Live browser testing and final GitHub Pages deployment confirmation are pending the latest Actions run.
