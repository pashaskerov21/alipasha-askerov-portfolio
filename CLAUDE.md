@AGENTS.md

# CLAUDE.md — Portfolio v2

Personal portfolio of **Alipasha Askerov** (Software Engineer, Baku). Being rebuilt from scratch on the `v2` branch; `main` still holds the old site and deploys to Vercel — do not merge `v2` into `main` until the new site is ready.

## Stack

- Next.js 16.5 (App Router, Turbopack, `cacheComponents` + `partialPrefetching` on), React 19.3, TypeScript strict
- Plain CSS with design tokens in `src/app/globals.css` (no Tailwind/SCSS yet — undecided)
- Fonts via `next/font`: Inter Tight (`--font-sans`), JetBrains Mono (`--font-mono`)
- Planned: React Three Fiber + custom GLSL, GSAP (ScrollTrigger, SplitText), Lenis

## Commands

```bash
npm run dev     # dev server
npm run build   # production build
npm run lint    # eslint
```

## Layout

```
src/app/          routes (layout.tsx, page.tsx, globals.css); src/app/lab/* = section prototypes
src/components/   chosen sections: preloader/ (boot), header/ (HUD + mobile pipeline menu), hero/ (name → project sphere)
src/data/         content source of truth: Information.ts, Projects.ts (41), Skills.ts
src/types/        data types
public/projects/  project screenshots      public/skills/  tech logos
public/personal/  portrait + CV PDF
public/concepts/  six standalone HTML design demos (reference only, not part of the app)
```

Path alias: `@/*` → `src/*` (e.g. `import { ProjectData } from "@/data"`).

## Design direction — "SYSTEM / SIGNAL"

Hybrid of `public/concepts/01-control-room.html` and `03-latent-space.html`:
graphite `#0E0E0C`, bone `#E8E6E1`, one signal orange `#FF4D00`; mono HUD labels, crosshair cursor, scroll-driven "pipeline" for experience, GPU particle field (noise → name → stack clusters) in the hero. Avoid light/editorial/glass styles. Read data from `src/data` directly in server components — there are no API routes.

## Constraints

- Never put secrets in client components; the contact form will use a server action.
- Respect `prefers-reduced-motion` and give mobile a lighter WebGL path.
