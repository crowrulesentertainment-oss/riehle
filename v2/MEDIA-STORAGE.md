# Riehle Family — Central Media Storage

## Architecture
- Website: GitHub Pages, `/riehle/v2/`
- Identity and family records: existing Riehle Family Supabase project `knmumexvxpesodavpbtf`
- Media object storage: CrowRules Entertainment Supabase project `cevylpnoexugwgygvtgu`
- Private bucket: `riehle-family-media`
- Edge Function: `riehle-family-media`

The Riehle Family login is unchanged. The browser sends the current Riehle Family access token to the CrowRules Edge Function. The function validates the token against the Riehle Family Auth API and checks active membership in `family_members` for the requested family before issuing signed upload or download access.

## Upload flow
1. The family member selects a file in a v2 module.
2. The website calls `riehle-family-media` with `action: create-upload`, the active family ID, filename and MIME type.
3. The function checks the signed-in user and active family membership, then creates a signed upload token in the private CrowRules bucket.
4. The browser uploads directly to Storage using `uploadToSignedUrl`; no service-role key is sent to the browser.
5. The resulting path is saved in the existing Riehle Family database row.

## File path convention
New files use:
`<family_uuid>/<user_uuid>/crmedia-<random_uuid>-<safe_filename>`

The `crmedia-` marker lets the website identify CrowRules-hosted media without adding columns or rewriting existing family rows.

## Playback and deletion
- New `crmedia-` paths use the Edge Function to issue a 60-minute signed URL or authorize deletion.
- Existing paths continue using their original Riehle Family Storage bucket and existing RLS rules.
- Legacy media is not automatically copied, moved or deleted.

## Bucket limits
- Private bucket.
- Maximum object size: 500 MiB.
- Allowed MIME types: common image, video, audio and document formats.
- The website's individual upload forms may apply smaller limits.

## Security notes
- The CrowRules publishable key in the browser is public by design.
- The CrowRules service-role key is used only inside the Edge Function's server environment.
- The function keeps JWT gateway verification disabled because it validates the separate Riehle Family JWT itself using the Riehle Auth API.
- Membership checks are performed using the caller's Riehle Family token and the existing family RLS policies.
- Do not make the bucket public or expose a service-role key in GitHub Pages.

## Legacy storage
Existing Riehle Family buckets remain untouched. Old media paths remain supported by the app's legacy playback and deletion fallback. Any bulk migration should be a separate, verified preservation task; this rollout does not move existing objects.
