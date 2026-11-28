# Riehle Family Home — Supabase connection

Riehle Family Home uses the existing CrowRules Supabase project but stores all family application data in the separate PostgreSQL schema `riehle`.

- Project ref: `cevylpnoexugwgygvtgu`
- Project URL: `https://cevylpnoexugwgygvtgu.supabase.co`
- Data schema: `riehle`
- Browser credential: publishable key only, stored in `assets/js/config.js`
- First household administrator email: `crowrulesentertainment@gmail.com`

## Live database foundation

The deployed schema contains households, memberships, chores, assignments, star transactions, rewards, reward requests, announcements, goals, calendar events, activity log, and invitations. RLS is enabled on all 11 tables. The schema has 26 policies, no anonymous table privileges, and membership/admin helper functions. Assignment updates are guarded so a member can submit their own assigned chore but cannot approve it or award themselves stars.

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


## Authentication and household workflows now implemented

The site now loads the Supabase JavaScript client and uses the `riehle` schema for all family records. The browser application includes:

- Email/password registration, sign-in, sign-out, and password-reset email request
- First-household creation restricted by database RPC to `crowrulesentertainment@gmail.com`
- Individual member invitation links (single-use, seven-day expiry, email match required)
- Chore library, weekly assignments, member chore submission, and administrator review
- Star awards written as immutable transactions after approval
- Reward requests and administrator approval with a balance check and star deduction
- Family roster, family goals, and announcements

The administrator creates an invitation link in the Admin page and shares it privately. **The app does not send invitation emails automatically**; this is deliberate because a public GitHub Pages app must not contain a service-role key. A recipient must register using the invited email address and invitation link.

## Required Supabase Auth URL configuration

In **Authentication → URL Configuration**, set the Site URL to:

`https://crowrulesentertainment-oss.github.io/riehle/`

Add this Redirect URL:

`https://crowrulesentertainment-oss.github.io/riehle/**`

Keep email/password authentication enabled. If email confirmation is enabled, a new user must confirm their email and then sign in again to complete household invitation acceptance. Do not turn off email confirmation just to make onboarding faster.

## Important security model

- The first household is created only through the database RPC that checks the authenticated email against the designated first-administrator email.
- Additional accounts cannot join by registering alone; a valid, unexpired, single-use invitation token and matching email are required.
- Invitations are stored as SHA-256 token hashes. Only the raw token is in the private link.
- Chore review and reward redemption are atomic database functions. Members cannot approve their own chores or award themselves stars.
- Member star totals are returned through a narrowly scoped aggregate RPC; members do not get transaction history for other people.
- No service-role or secret key is used by the website.

The frontend code is committed, but it still needs a live browser test after GitHub Pages publishes and the Supabase Auth redirect URLs above are saved. Do not treat a successful GitHub commit as proof that a real account has signed in.
