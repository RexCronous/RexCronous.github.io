# Dogfood QA Report: cronous.my.id Dev Redesign

- **Target URL**: `http://100.108.127.10:15180/` (dev branch `redesign-portfolio`)
- **Scope**: Core Portfolio redesign (Hero, About, Projects, Contact, Navigation, Responsiveness)
- **Engine**: Astro 7.3.2 + Static Assets
- **Total Issues Found**: 4 (0 Critical, 2 Medium, 2 Low)

## Summary Table

| ID | Severity | Category | Area | Description |
|---|---|---|---|---|
| ISSUE-01 | Medium | Visual/A11y | Desktop & Mobile | Hero summary body text contrast is too dark (`--text-muted` against `#070919`) |
| ISSUE-02 | Medium | Visual/UX | Mobile | Clock widget emblem and `LOCAL TIME / 07` collide/overlap with clock dial |
| ISSUE-03 | Low | UX | Desktop & Mobile | Old legacy `script.js` still contains `disableScroll()` event handlers that fight native wheel scrolling if preloader is not clicked |
| ISSUE-04 | Low | Visual | Mobile | Vertical whitespace above hero clock on narrow viewports pushes headline and project cards far below the fold |

## Evidence
- Desktop screenshot: `MEDIA:/home/rexadmin/Projects/cronous-site-dev/dogfood-output/screenshots/home.png`
- Mobile screenshot: `MEDIA:/home/rexadmin/Projects/cronous-site-dev/dogfood-output/screenshots/mobile.png`

## Verified Assets & Routes
- All 17 static files (stylesheets, fonts, SVG icons, BGM audio, scripts) returned HTTP 200 (0 missing assets).
- Astro production static build: PASS (`dist/index.html` compiled cleanly in ~600ms).
