# Container and dependency security remediation

## Outcome

The [baseline scan](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52781281511) failed the existing staging gate. The [remediation scan](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52788018058) passed with zero high or critical findings and no exceptions used. Both runs retain unsuppressed Trivy JSON, CycloneDX SBOMs, image IDs, layer digests, npm and NuGet reports in their supply-chain-evidence artifacts. Artifacts expire according to GitHub retention settings.

The vulnerable Dockerfiles and POS package manifests and lockfile match the pre-remediation main branch. The affected runtime images and POS build dependencies were inherited. The operations console already used Angular 22.3.2 and its npm audit was clean. The AI agent feature code was unchanged.

## Findings and changes

| Component and origin | Previous | Updated | Evidence and decision |
|---|---|---|---|
| ASP.NET Core and .NET runtime in API image | 10.0.15 | 10.0.16 | Eight high findings in runtime assemblies. Updated the actual ASP.NET runtime base and SDK image, not application NuGet references. [Microsoft December security release](https://github.com/dotnet/core/issues/10735). |
| .NET SDK | SDK image 10.0, global.json 10.0.100 | SDK image and global.json 10.0.405 | Same .NET 10 target. [Release metadata](https://github.com/dotnet/core/blob/main/release-notes/10.0/10.0.16/10.0.16.md). |
| Go standard library in Caddy and gosu binaries | 1.27.3 | 1.27.5 | Rebuilt both binaries with the patched digest-pinned compiler. CVE-2026-97044, 97048, 97049, 97050 and 97053. [Go release guidance](https://go.dev/blog/go-256ecc-pqc). |
| Caddy and Go modules | Caddy 2.11.7, x/net 0.62.0, compress 1.20.1 | Caddy 2.11.9, x/net 0.65.0, compress 1.21.0 | CVE-2026-97044 and CVE-2026-116591. Explicit compatible Go module versions, checksum verification and actual binary SBOM confirm the update. [Caddy release](https://github.com/caddyserver/caddy/releases/tag/v2.11.9). |
| Legacy JOSE in Caddy | Smallstep certificates 0.30.2, crypto 0.91.0, JOSE v3.0.5 | certificates 0.31.0, crypto 0.95.0, JOSE v4.1.9 | CVE-2026-116587 has no patched v3 release. The supported Smallstep upgrade removes v3 from the built binary; no exception was added or renewed. [Advisory](https://github.com/advisories/GHSA-mgcc-cww5-fp2q) and [upstream migration](https://github.com/smallstep/certificates/issues/2847). |
| PostgreSQL and Caddy runtime bases | Existing 17-alpine and 2-alpine digests | Refreshed official digests | PostgreSQL major remains 17. gosu is rebuilt from the same pinned upstream source. The operator image removes the unused helper. OS package updates remain enabled. |
| POS Angular tooling | Angular build 22.2.5, CLI and framework 22.2.3 | Angular packages 22.3.2 | Updated the compatible set together and regenerated the lockfile. No forced audit fix or peer-dependency bypass. Console remains at 22.3.2. |

The official registry manifest digests used by the Dockerfiles are pinned below.

- SDK 10.0.405 `sha256:20ea3ff66cb468380b277c332b64cf816a385e44179a11f43fbd9385de4b0f60`
- ASP.NET 10.0.16 `sha256:482bca7e7729e4a3231f67968b91a9ae167943e8d9f1c9b3e8f4ec0216c3afeb`
- Go 1.27.5 Alpine `sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa`
- Caddy Alpine `sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0`
- PostgreSQL 17 Alpine `sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325`

## npm dependency paths

The baseline npm report counts vulnerable package entries, including parent packages affected by transitive advisories. The paths below are development/build tooling and are not shipped as server executables in the static web runtime. Angular framework packages are production dependencies and were patched together for compatibility. The console audit returned zero findings.

| Baseline path | Severity | Version change | Advisory |
|---|---|---|---|
| @angular/build → vite | Critical | 8.3.5 → 8.4.6 | [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) |
| @angular/build → beasties → css-select → domutils | High | 4.0.2 → 4.1.2 | [42h4](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [qx47](https://github.com/advisories/GHSA-qx47-vpjg-465w), [f3vc](https://github.com/advisories/GHSA-f3vc-4w2g-4762), [5pwf](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj), [pvqx](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp), [67qx](https://github.com/advisories/GHSA-67qx-9g9r-35qr) |
| @angular/build → parse5-html-rewriting-stream → parse5 | High | 8.0.1 → 8.1.1 | [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) |
| @angular/build → beasties → css-what | Moderate | 8.0.0 → 8.1.0 | [4x64](https://github.com/advisories/GHSA-4x64-245j-54h4), [2xp8](https://github.com/advisories/GHSA-2xp8-p559-r942), [9j36](https://github.com/advisories/GHSA-9j36-46c5-8qff) |
| @angular/build / @angular/cli → semver | Moderate | 7.8.5 → 7.8.6 | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) |

The direct @angular/build package was reported critical through Vite and @angular/cli moderate through semver. No overrides were required. Both lockfiles install with npm ci.

## Scan comparison

Counts are Trivy findings per image, including lower severities. The reports are unsuppressed and advisory databases may change over time.

| Image | Before critical / high / medium / low / unknown | After critical / high / medium / low / unknown |
|---|---|---|
| API | 0 / 8 / 40 / 6 / 0 | 0 / 0 / 35 / 5 / 0 |
| Web | 0 / 8 / 28 / 0 / 1 | 0 / 0 / 20 / 0 / 0 |
| Database | 0 / 5 / 3 / 1 / 0 | 0 / 0 / 1 / 1 / 0 |
| Operations | 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 |

POS npm reported 2 critical, 2 high and 3 moderate package entries before and zero afterward. NuGet transitive scans reported no vulnerable packages. Remaining medium and low image findings remain visible in the reports. No scanner thresholds, exceptions, MFA, CSRF, session controls or container isolation policies were relaxed.

## Verification

The remediation commit `701138101c2fef0b860ae1825e56dda270acf67c` passed [AI operations](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52788018037), [POS integration](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52788018052), [security operations](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52788017998) and the [container release gate](https://github.com/danishirfan21/MerchantOS-POS/actions/runs/52788018058). The CI job built all four images, scanned their immutable image IDs and generated SBOMs. The pull-request run records its merge revision in the scan summary.

Local verification passed 111 POS .NET tests against disposable PostgreSQL, 22 POS and 2 console Angular tests, both production builds, 15 agent tests, 21 MCP tests, four live POS workflows, MFA, CSRF, revocation and expiry checks, nine security-gate tests using canonical LF Caddyfile bytes, six credential-audit tests, NuGet and npm audits, and Bicep compilation. The default POS test run skips two database-dependent tests, which passed in the disposable run. Windows working-tree CRLF changes the Caddyfile hash, so the gate unit suite uses an isolated copy with repository LF bytes.

## Readiness and limitations

The existing gate approves only isolated disposable single-instance staging. Public production remains **NO-GO**. No cloud resources were provisioned or deployed. Azure execution remains unverified. No security policy exception was changed. Base OS package repositories and advisory databases can change, so repeat the image scan for each release. Digest-pinned bases do not guarantee byte-identical builds when OS packages are refreshed.

The lockfile refresh also resolved Playwright from 1.64.1 to 1.66.1 and Vitest from 5.0.5 to 5.1.2 within their existing declared ranges. These are development tools. Browser binaries must match the locked Playwright revision. The existing operational security and recovery suite passed in GitHub Actions; its Linux and service fixtures were not run locally on Windows.
