# Repository Guidelines

## Project Structure & Module Organization

Đà Nẵng Cozy Walk is a Vietnamese-language walking game built with React, TypeScript, and Three.js. `src/App.tsx` creates the game engine and connects its callbacks to React state. Put HUD, dialogue, and menu changes in `src/components/`. Keep rendering, input, camera movement, and the game loop in `src/engine/`. Update `src/types/game.ts` when a change affects types shared by the engine and UI.

Define new regions alongside `src/data/regions/myKheBeach.ts` and register them in `src/data/regions/index.ts`. Bo’s dialogue lives in `src/data/bo-dialogue.ts`. Static images live in `public/assets/`. For procedural artwork, edit the generators in `src/engine/`, including `textures.ts` and `sprites.ts`.

## Build, Test, and Development Commands

Use Bun and a Node.js version supported by Vite (20.19+ on the 20.x line, or 22.12+).

- `bun install` installs dependencies from the committed Bun lockfile.
- `bun run dev` starts Vite at `http://localhost:3000`.
- `bun run lint` checks TypeScript types with `tsc --noEmit`.
- `bun run build` creates the production bundle in `dist/`.
- `bun run preview` serves the production build locally.

## Coding Style & Naming Conventions

Match nearby TypeScript files. Use two-space indentation, single-quoted imports, and semicolons. Use PascalCase for components, classes, and types, camelCase for functions and variables, and uppercase snake case for constants such as `DEFAULT_REGION_ID`. Use `import type` for type-only dependencies. Keep player-facing text in Vietnamese. When adding Three.js resources, release them through the owning subsystem’s `dispose()` method.

## Testing Guidelines

Run `npx tsx --test src/engine/*.test.ts` from the repository root. Tests use `node:test` and `node:assert/strict`. Place each `*.test.ts` beside its module and name cases for observable behavior. See `math.test.ts` for camera-relative movement and collision examples. The repository defines no coverage threshold.

## Commit & Pull Request Guidelines

Recent feature commits use `feat:` followed by a short imperative summary, as in `feat: add companion system for Bo`. In a pull request, describe the gameplay or developer-facing change, link any related issue, and list the checks you ran. For visible changes, include a screenshot or short clip showing the affected scene or interaction.
