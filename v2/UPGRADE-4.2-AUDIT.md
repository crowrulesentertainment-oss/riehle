# Riehle Family Hub 4.3 — Phase 8 Communication Upgrade

**Audit date:** 2026-12-26  
**Repository:** `crowrulesentertainment-oss/riehle`  
**Target:** `/v2/`  
**Supabase project:** existing Riehle Family project

## Executive summary

The V2 application had a broken module-registration boundary: the boot code allowed only a short list of module IDs, while the actual page set was much larger. The module registry itself contained only the planner and journal definitions. As a result, many linked workspace pages were redirected to the hub or had no registered feature definition.

This repair restores the registry and adds schema-backed create/read workflows across the existing family workspaces. It does not replace the V2 architecture or change the database.

## Repairs in this branch

- Registered 23 V2 workspaces and retained the existing special handlers for chores, shoutouts, points, rewards, search and administration.
- Added 64 create-first forms spanning 58 distinct Supabase tables. Forms use existing column names, existing family IDs, and signed-in user/member IDs. New generic forms do not expose destructive delete controls; inline editing is deferred until role-specific browser tests are complete. Existing planner and journal behavior is preserved.
- Added feature-level role restrictions so adult-managed data can remain visible read-only to other family members where the database policies permit it.
- Kept finance access limited to owner, admin and adult roles. Personal health records remain owner-scoped by the existing database policies.
- Reconnected the calendar and family-history tree/map renderers to their workspace pages.
- Changed the genealogy tree to use the current `family_history_people`, `family_history_relationships` and `family_history_events` tables first, while retaining the older ancestor tables as a compatibility fallback.
- Added private profile-photo handling through the existing family-media signing flow.
- Corrected the video-shoutout interface to match the database constraints: 250 MiB maximum and 120 seconds maximum. The recorder stops before the database duration boundary, and uploaded files are checked before insert.
- Expanded the hub to 30 workspace links, including Family Rules.
- Added a V2-local copy of the public browser configuration and a local PWA icon so the scoped service worker can load both offline.
- Refreshed the install manifest name and icon path for the 4.2 release.
- Updated the service worker to network-first navigation/assets, cache all V2 pages and local configuration for offline shell access, ignore script version query strings on cache fallback, and use a new cache version.
- Added CI checks for JavaScript syntax, declared module registrations, and local V2 links/assets.

## Live schema verification

Read-only inspection of the connected Supabase project found:

- 102 public tables.
- Row Level Security enabled on all 102 tables.
- Every configured form table exists.
- Every configured form field, automatic insert field, upload metadata field, and relation-table label field matches the live schema.

No database writes were performed as part of this audit.

## Security review — intentionally not changed here

The Supabase Security Advisor reports outstanding items that need their own reviewed database migration:

- `award_points_for_chore_completion()` is a `SECURITY DEFINER` trigger function with execute grants reported for `anon` and `authenticated`. Its trigger-only execution model should be reviewed and its direct execute grants narrowed in a separate migration.
- `lookup_family_exhibit_share()` is also `SECURITY DEFINER`, but its implementation validates a hashed share token, revocation, expiry, view limits and published-exhibit status before returning a limited public payload. Keep this separate from the trigger-function finding.
- The advisor reports 36 groups of multiple permissive policies, 119 foreign keys without supporting indexes, 113 unused indexes and one duplicate index. These need query/policy review before cleanup.
- Leaked-password protection is not enabled in Auth.

RLS remains enabled and unchanged. No policies, grants, functions, Edge Functions, buckets, Auth settings or live records were modified.

## Release gates still required

1. GitHub Actions syntax, module-route and local-link checks must pass.
2. Test manager and member sign-in in a real browser.
3. Test Owner, Admin, Adult and Member visibility and write permissions.
4. Test private image, document, audio and video uploads, including download signing and cleanup.
5. Test service-worker update and offline navigation on desktop and mobile.
6. Review the outstanding Security Advisor findings in a separate migration before making any database security changes.

**Release status:** branch/PR only; not merged or promoted to the live GitHub Pages site.


## Phase 8 communication implementation

- Added a family message board using `family_messages`; inserts bind the signed-in sender and family ID, while reads remain protected by the existing family-membership RLS policy.
- Added private one-to-one messaging using `family_direct_messages`; thread queries are restricted to the signed-in user and selected recipient, and read receipts update only messages addressed to the signed-in user.
- Added family polls using `family_polls` and `family_poll_votes`; poll options are constrained to 2–8 unique entries, each member has one vote per poll, and an existing vote can be changed while the poll remains open. Database policies validate family membership, option values and poll closing time.
- Added self-managed member biographies using `family_member_profiles`; only the signed-in user's profile is loaded and edited by this interface.
- Retained the existing shared-notes and private-document forms.
- Added responsive communication styles and precached the new local JavaScript/CSS assets for offline shell operation.
- No database migrations, RLS policies, grants, functions, Auth settings, storage buckets or live records were changed.

## Phase 8 validation

GitHub Actions checks JavaScript syntax, module registration, local routes/assets and service-worker precache paths. Interactive message, direct-message, vote and profile tests should be repeated against the deployed site with family test accounts before further database or permission changes.
