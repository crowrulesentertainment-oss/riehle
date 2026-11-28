# Riehle Family Home — Supabase connection

Riehle Family Home uses the existing CrowRules Supabase project but stores all family application data in the separate PostgreSQL schema `riehle`.

- Project ref: `cevylpnoexugwgygvtgu`
- Project URL: `https://cevylpnoexugwgygvtgu.supabase.co`
- Data schema: `riehle`
- Browser credential: publishable key only, stored in `assets/js/config.js`
- First household administrator email: `crowrulesentertainment@gmail.com`

## Live database foundation

The deployed schema contains households, memberships, chores, assignments, star transactions, rewards, reward requests, announcements, goals, calendar events, and activity log tables. RLS is enabled on all 11 tables. The schema has 26 policies, no anonymous table privileges, and membership/admin helper functions. Assignment updates are guarded so a member can submit their own assigned chore but cannot approve it or award themselves stars.

## One-time Supabase Dashboard setting

The custom schema must be exposed to the Data API before browser code can query it:

1. Open the Supabase project dashboard for `cevylpnoexugwgygvtgu`.
2. Go to **Project Settings → API** (Data API / Exposed schemas).
3. Add `riehle` to the exposed schemas. Keep existing exposed schemas unchanged.
4. Do not grant the `anon` role access to `riehle`. The app uses authenticated sessions and RLS.
5. Never copy a service-role or secret key into this repository.

## Important implementation status

The database foundation and public publishable-key configuration are in place. The current site pages still include local/demo data code; the authentication screens and live Supabase CRUD integration must be completed before treating the site as production-connected. Do not use the demo profile switcher for real household access.

## First administrator

The intended first administrator is `crowrulesentertainment@gmail.com`. After the sign-in flow is implemented, that account will create the household. The database trigger automatically creates that user's membership with the `admin` role. This email setting is a configuration reference only; it does not create an Auth user, send an invitation, or grant administrator access by itself. Additional family accounts are added by an administrator; users cannot promote themselves.
