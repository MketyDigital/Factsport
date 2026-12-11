# M185 — Standard WS1 migration preparation (staging only)

Target: rg-factsport-v2-staging / asp-factsport-logic-standard-staging / la-factsport-standard-staging, westus, WS1. No live Azure mutation authorized before inspection. Existing Consumption resources remain in their current states.

## Source-controlled package

`infra/azure/logic-standard-staging/` contains two separate Stateful workflows: sports-sync and editorial-ai. Definitions are copied without action/trigger changes from the corresponding Consumption ARM templates; only definition-level parameter declarations are moved to shared parameters.json. Each parameter references a uniquely named Azure app setting. Standard does not support SecureString workflow parameters: use Key Vault references in the app settings for all six existing bearer tokens, retain secure inputs and outputs, and never store token values in source or local.settings.json. Existing Cloudflare endpoints, roles, write gates and AI master key are unchanged. No direct database connection is introduced.

## Deployment gates

1. Run the read-only inspection script and review exact live source-definition parity, target kind, plan/SKU, region, HTTPS, storage/settings presence, current workflow inventory and Consumption states. If any mismatch, stop. Inspect Standard workflow inventory in portal if API unavailable. Do not overwrite existing unrelated workflows or host configuration.
2. Verify same staging worker endpoints and existing secret values from approved secret store. ARM secure parameter values cannot be recovered from GET. Do not rotate any working secret just to copy it. If values unavailable, separately plan coordinated recovery (not included here).
3. Configure target app settings from manifest, with Key Vault-backed bearer tokens and matching existing origins; set Workflows.sports-sync.FlowState=Disabled and Workflows.editorial-ai.FlowState=Disabled before deploying. Verify state settings after deployment. Do not enable either Standard workflow in parallel with its Consumption counterpart. Use Microsoft-supported ZIP deploy, packaging ONLY contents of logic-standard-staging directory after reviewing existing target host settings. Runtime deployment and configuration commands will follow inspection.
4. Validate both workflows show Stateful and Disabled and all protected actions remain secured. Compare runtime defaults for omitted retry policies (ESPN actions) and queue behavior; source preserves explicit policies exactly, not a proof that platform defaults are identical. Dry-run endpoint/auth tests use existing workers, not real scheduled writes.
5. Separate explicit cutover: disable source sports Consumption, drain in-flight/queued runs, then enable Standard sports. Verify one-minute/five-minute/twice-daily/half-hour behavior and eight-second spacing; rollback by disabling/draining Standard before enabling original. AI stays disabled until credential, real reviewed draft and spend gate pass; preserve existing source AI state. Never delete Consumption resources or change production/Prediction.

Azure inspection and runtime validation have not yet occurred; source parity CI is not deployed-resource parity.
