# M176 — Live-poller staging recovery

Date: 2026-12-09  
Branch: `refactor/factsport-v2`  
Status: Azure staging resources were created in West US, but poller package deployment and app staging dispatch did not complete. The retry guard had an incorrect Azure CLI query path; corrected in this milestone. Production remains untouched.

## Observed staging state

The Cloud Shell screenshot showed the tagged resource group `rg-factsport-v2-live-staging` in `westus`, containing:

- Storage account `fspv2stg693b87c2`
- Flex hosting plan `ASP-rgfactsportv2livestaging-3a60…`
- Function App `factsportv2stg693b87c2`

A query against top-level `state` and `functionAppConfig` returned null. The ARM resource schema places these fields under `properties`; see [Microsoft Web Apps Get REST schema](https://learn.microsoft.com/en-us/rest/api/appservice/web-apps/get?view=rest-appservice-2024-04-01). The helper was reading `functionAppConfig` from the wrong path, so its Flex configuration guard rejected the existing app.

## Change

Updated both Function App configuration reads in `infra/azure/functions/live-poller/deploy-staging-cloudshell.sh` to query `properties.functionAppConfig`. The existing Node 24, Flex, and zero Always Ready checks remain in force.

Commit: `8e4cc1e455c73afb0f95daa636b914e8944da402`

## Deployment boundary and next steps

- The retry stopped at the configuration guard. It therefore did not run `gh secret set`, app settings, ZIP deployment, the authenticated Table Storage smoke, or app staging workflow dispatch.
- The connected GitHub CLI session confirmed `ADMIN` permission for `MketyDigital/Factsport`; the shell session is ephemeral, so authentication must be repeated after a new session.
- No new app staging workflow dispatch was present in GitHub at the time of this note.
- Pull the latest branch commit, inspect `properties.functionAppConfig` on the existing Function App, then rerun the guarded helper only if it reports Node 24 and an empty Always Ready list.
- The helper must reuse the tagged West US staging resources. Do not delete them or create a second poller resource group.
- After the helper passes, verify the staging workflow, authenticated deactivate smoke, active linked-fixture updates, Cloudflare fallback/recovery, and cost evidence before deciding whether a separate staging dispatch may enable Azure primary.

No production route, DNS, database, scheduler, or provider credentials were changed.
