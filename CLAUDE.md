@AGENTS.md

# CLAUDE.md — Portfolio v2

Personal portfolio of **Alipasha Askerov** (Software Engineer, Baku). The v2 rebuild lives on `main`, which deploys to Vercel.

## Stack

- Next.js 16.5 (App Router, Turbopack, `cacheComponents` + `partialPrefetching` on), React 19.3, TypeScript strict
- Plain CSS with design tokens in `src/app/globals.css` (no Tailwind/SCSS yet — undecided)
- Fonts via `next/font` in `src/app/layout.tsx`: Chakra Petch (titles, `--font-display`), Space Grotesk (text, `--font-sans`), Geist Mono (labels, `--font-mono`)
- GSAP (ScrollTrigger) + Lenis smooth scroll; the contact form posts to a server action that sends via EmailJS (env keys, see .env.example)

## Commands

```bash
npm run dev     # dev server
npm run build   # production build
npm run lint    # eslint
```

## Layout

```
src/app/          routes (layout.tsx, page.tsx, globals.css)
src/components/   chosen sections: preloader/, header/, hero/, work/, pipeline/, stack/, about/, contact/ (form → server action → EmailJS, keys in .env.local); range/ = the /playground firing range
src/data/         content source of truth: Information.ts, Work.ts (projects)
src/types/        data types
public/projects/  project screenshots      public/skills/  tech logos      public/playground/models/  rifle GLBs
public/personal/  portrait + CV PDF
```

Path alias: `@/*` → `src/*` (e.g. `import { ProjectData } from "@/data"`).

## Design direction — "SYSTEM / SIGNAL"

Hybrid of two early concepts, "control room" and "latent space" (the HTML demos were removed):
graphite `#0E0E0C`, bone `#E8E6E1`, one signal orange `#FF4D00`; mono HUD labels, crosshair cursor, scroll-driven "pipeline" for experience, GPU particle field (noise → name → stack clusters) in the hero. Avoid light/editorial/glass styles. Read data from `src/data` directly in server components — there are no API routes.

## Constraints

- Never put secrets in client components; the contact form will use a server action.
- Respect `prefers-reduced-motion` and give mobile a lighter WebGL path.
