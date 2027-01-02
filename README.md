# preview

pre-review for hack club shippers. paste a repo, get the checklist a first-pass reviewer would give you — _before_ you ship to a YSWS.

## how it works

1. enter a public git repo url (github, gitlab, bitbucket, codeberg, gitea…), an optional demo link, project type (hardware/software), optionally a YSWS to tailor checks, optionally link hackatime for hour checks.
2. preview downloads a tarball of the repo server-side and runs checks: README quality, commit history, file organization, secrets, demo link, and for hardware: BOM, schematics/PCB files, modifiable CAD, firmware, journal.
3. you get a pass/improve/fix checklist, stat tiles, and a “ready to ship / almost / needs work” verdict. fix things, hit **re-check**.

nothing is stored — every check is a fresh, stateless fetch.

## what gets checked

the rules follow the #horizons shipping guide, per project type:

| type | what preview looks for |
| --- | --- |
| web app / site | demo link is deployed somewhere that stays up — localhost and tunnels (ngrok, bore…) fail, and so does a `vercel.com/<you>/<project>` dashboard link instead of the public `*.vercel.app` url |
| desktop app | a github release with a build, plus README notes on os/arch and first-run steps (smartScreen, gatekeeper) |
| cli tool | a release page with a compiled binary per os — a package-host listing alone is only a warning |
| python script / cli / desktop app | a compiled binary (pyinstaller, nuitka…) on a release — raw `.py` files fail. python web apps are checked as web apps instead |
| android app | an apk on a github release (or a store listing) |
| ios app | a demo video linked in the README, since reviewers can’t install unsigned builds |
| hardware | BOM, schematic/board files, gerbers, wiring diagram, firmware, journal. optionally, a schematic viewable without CAD software (exported PDF or a KiCanvas link) |
| cad | a slicer-ready export (.stl/.3mf/.dxf) alongside editable cad source |

every README is also judged for the basics reviewers reject on: a real description, screenshots, tech stack, motivation, a how-it-works section, and whether it reads as AI-written.

## dev

```bash
npm install
npm run dev
```

for hackatime login, create an oauth app at https://hackatime.hackclub.com/oauth/applications
(redirect: `http://localhost:5173/auth/hackatime/callback`, scopes `profile read`, confidential ✔)
and copy `.env.example` → `.env` with the credentials.

## deploy (vercel)

push this repo and import it in vercel; adapter-vercel is already configured.
set `HACKATIME_CLIENT_ID` / `HACKATIME_CLIENT_SECRET` (and optionally `GITHUB_TOKEN`) in project env vars.

## editing

- **all user-facing strings**: [`src/lib/strings.ts`](src/lib/strings.ts)
- **the YSWS program list** (thresholds, journal requirements, ship-from-preview flag): [`src/lib/data/ysws.ts`](src/lib/data/ysws.ts)
- **check logic**: [`src/lib/server/checks/index.ts`](src/lib/server/checks/index.ts)

## architecture

```
repo url ──▶ parseUrl ──▶ planFetch (per-host: default branch, commit count, tarball url)
                     └──▶ fetchSnapshot (download tarball ≤ 100MB, extract, keep review-relevant files;
                                     github repos over the limit fall back to the git trees api + per-file fetches)
                     └──▶ runChecks (snapshot + type + ysws + hackatime hours)
                     └──▶ report page (sveltekit ssr)
```

hackatime oauth lives under `/auth/hackatime`; the token stays in an httpOnly cookie, never in the repo snapshot path.
