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
