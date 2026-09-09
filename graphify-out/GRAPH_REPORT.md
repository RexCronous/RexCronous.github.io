# Graph Report - .  (2026-09-10)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 113 nodes · 105 edges · 25 communities (13 shown, 12 thin omitted)
- Extraction: 83% EXTRACTED · 16% INFERRED · 1% AMBIGUOUS · INFERRED: 17 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b46a333a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 9|Community 9]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]
- [[_COMMUNITY_Community 17|Community 17]]
- [[_COMMUNITY_Community 18|Community 18]]
- [[_COMMUNITY_Community 19|Community 19]]
- [[_COMMUNITY_Community 21|Community 21]]
- [[_COMMUNITY_Community 22|Community 22]]
- [[_COMMUNITY_Community 23|Community 23]]
- [[_COMMUNITY_Community 24|Community 24]]

## God Nodes (most connected - your core abstractions)
1. `Dogfood QA Report: cronous.my.id Dev Redesign` - 8 edges
2. `scripts` - 5 edges
3. `engines` - 2 edges
4. `astro` - 2 edges
5. `allowScripts` - 2 edges
6. `preventDefault()` - 2 edges
7. `preventDefaultForScrollKeys()` - 2 edges
8. `animateLogo()` - 2 edges
9. `startGlitchInterval()` - 2 edges
10. `resize()` - 2 edges

## Surprising Connections (you probably didn't know these)
- `Clock Number SVG` --conceptually_related_to--> `ISSUE-02: Clock widget emblem and LOCAL TIME / 07 collide/overlap`  [INFERRED]
  public/assets/img/clockNumber.svg → dogfood-output/report.md
- `Dogfood QA Report: cronous.my.id Dev Redesign` --references--> `Desktop screenshot of cronous.my.id dev redesign`  [EXTRACTED]
  dogfood-output/report.md → dogfood-output/screenshots/home.png
- `Dogfood QA Report: cronous.my.id Dev Redesign` --references--> `Mobile screenshot of cronous.my.id dev redesign`  [EXTRACTED]
  dogfood-output/report.md → dogfood-output/screenshots/mobile.png
- `Font information for Android Assassin` --references--> `License for Android Assassin font`  [INFERRED]
  public/assets/misc/fonts/android-assassin-font/info.txt → public/assets/misc/fonts/android-assassin-font/misc/license.txt
- `Font information for Metropolis` --references--> `Terms of Use for Metropolis font`  [INFERRED]
  public/assets/misc/fonts/metropolis-font/info.txt → public/assets/misc/fonts/metropolis-font/misc/! ! ! TERMS OF USE.txt

## Import Cycles
- None detected.

## Communities (25 total, 12 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.12
Nodes (16): Astro CLI, Astro Discord Server, .astro file type, .md file type, npm create astro command, npm install command, npm run astro command, npm run build command (+8 more)

### Community 1 - "Community 1"
Cohesion: 0.13
Nodes (8): animateLogo(), hourHand, logo, minsHand, preventDefault(), preventDefaultForScrollKeys(), secondHand, startGlitchInterval()

### Community 2 - "Community 2"
Cohesion: 0.15
Nodes (13): Astro, Astro 7.3.2, Dogfood QA Report: cronous.my.id Dev Redesign, Desktop screenshot of cronous.my.id dev redesign, Mobile screenshot of cronous.my.id dev redesign, ISSUE-01: Hero summary body text contrast, ISSUE-02: Clock widget emblem and LOCAL TIME / 07 collide/overlap, ISSUE-03: Old legacy script.js still contains disableScroll() event handlers (+5 more)

### Community 3 - "Community 3"
Cohesion: 0.15
Nodes (12): allowScripts, esbuild, engines, node, name, scripts, astro, build (+4 more)

### Community 4 - "Community 4"
Cohesion: 0.36
Nodes (8): Astro Components Guide, Astro Content Collections Guide, astro dev command, Astro Documentation, Astro Framework Components Guide, Astro Internationalization Guide, Astro Routing Guide, Astro Styling Guide

### Community 5 - "Community 5"
Cohesion: 0.25
Nodes (8): cronous.my.id Dev Redesign Project, Desktop screenshot of full-v3, Mobile screenshot of full-v3, Mobile screenshot after fix, Mobile screenshot of v3, Desktop screenshot of redesign-v2, Mobile screenshot of redesign-v2, Hoshimachi Suisei character image

### Community 6 - "Community 6"
Cohesion: 0.60
Nodes (4): initStars(), render(), resize(), spawnComet()

### Community 8 - "Community 8"
Cohesion: 0.50
Nodes (3): exclude, extends, include

### Community 9 - "Community 9"
Cohesion: 1.00
Nodes (3): Android Assassin Font, Font information for Android Assassin, License for Android Assassin font

### Community 10 - "Community 10"
Cohesion: 1.00
Nodes (3): Metropolis Font, Font information for Metropolis, Terms of Use for Metropolis font

## Ambiguous Edges - Review These
- `cronous.my.id Dev Redesign Project` → `Hoshimachi Suisei character image`  [AMBIGUOUS]
  public/assets/img/Hoshimachi-Suisei.png · relation: conceptually_related_to

## Knowledge Gaps
- **40 isolated node(s):** `name`, `type`, `version`, `node`, `dev` (+35 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `cronous.my.id Dev Redesign Project` and `Hoshimachi Suisei character image`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `dependencies` connect `Community 2` to `Community 3`?**
  _High betweenness centrality (0.129) - this node is a cross-community bridge._
- **Why does `Dogfood QA Report: cronous.my.id Dev Redesign` connect `Community 2` to `Community 5`?**
  _High betweenness centrality (0.121) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `cronous.my.id Dev Redesign Project` (e.g. with `Desktop screenshot of full-v3` and `Mobile screenshot of full-v3`) actually correct?**
  _`cronous.my.id Dev Redesign Project` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Are the 2 inferred relationships involving `Astro` (e.g. with `Astro 7.3.2` and `Favicon SVG`) actually correct?**
  _`Astro` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `type`, `version` to the rest of the system?**
  _43 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._