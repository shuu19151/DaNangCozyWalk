# Build a building module (Đà Nẵng Cozy Walk)

Use when creating a new building, or redesigning an existing one, from reference photos. This skill covers ONLY the building itself. Where it goes, which way it faces and what it replaces belong to `danang-place-building`. Read `CLAUDE.md` first if you have not this session. Talk to the user in Vietnamese.

## Principle
A building is a pure module in its own local frame. It knows nothing about the lot, world position, rotation, neighbours, roads or the map. If it must fit different lots, expose size as explicit options; never read lot or region data.

## 1. Intake
Ask only what the photos and the repo cannot answer, in one batch (AskUserQuestion when available).
1. Reference photos: for each one, which face (front / side / back), camera angle (far, street level, from below), day or night. If faces are missing, say which parts you will have to guess.
2. Real dimensions: width x depth x height, number of floors. Which dimensions may scale and which are fixed.
3. Signature features: the 2-3 things that must survive simplification (for example a diagonal cut, a crown, four columns).
4. Materials and colours of podium, body and top. Signs: exact text, colours, glow at night or not.
5. Function: a solid box collider, or passable parts (arcade, canopy, lobby)?
6. Detail level: street-side hero (many details) or mid-ground (cheap, instanced).
7. Landmark: ID and display name, or none.
Do NOT ask about location, lot, orientation or neighbours. That is `danang-place-building`.

## 2. Spec card and sanity check
Write a short spec card: footprint (w x d), height, front face, signature features, materials, colliders, landmark. Compute the facade-width : height ratio as seen from the front (width runs along local X). If a hero tower is slimmer than about 1:7, or the footprint disagrees with the photos, tell the user and offer options (wider footprint, lower height, accept as is) BEFORE building. Wait for the user to confirm the card.

## 3. Module contract (`src/engine/buildings/<name>.ts`)
- Local frame: origin at the footprint centre on the ground (y = 0). The facade faces local +Z; its width runs along local X, its depth along Z. World axes (+X north, +Z east) are not used inside the builder.
- Export `<NAME>_SPEC = { footprint: { w, d }, height }` and `build<Name>(opts, trackGeo, trackMat, trackTex?)`. Add `opts` (for example `{ quality }`, optionally `{ width, depth }`) only for what really varies.
- Return `{ group, spec, litMats, colliders, landmarkId? }`. If `src/engine/buildings/` already has a shared building-module type, reuse it; otherwise add a small one.
- `group` sits at the origin, unrotated. Colliders are local AABBs with no world offsets.
- Never import or call `placement`, `coastalScenery`, `lots`, region data or `data/avenue*`. No `tryPlace` inside a builder.
- Every geometry, material and texture goes through `trackGeo` / `trackMat` / `trackTex`. Night-glow materials are returned in `litMats` (the caller sets emissiveIntensity). No per-frame update or allocation. Batch static boxes with `mergeStatic.ts` or instance repeats. Repeating textures keep a constant metres-per-tile. Honour `QualityLevel` (fewer lights and details on `low` and on software GL).
- Every part, including canopies, signs and crowns, stays inside `spec.footprint`.

## 4. Visual check
Use the shared `tools/building-preview.html?b=<id>`: add one line for the new module to `PREVIEW_BUILDINGS` in `tools/building-registry.ts` (camera presets derive from `spec`, no per-building page). It renders the module in its local frame only, with no scene dependency. Views: overview, front, from below at street level, base, top; each at day, dusk and night. Compare with every reference photo and list the remaining differences. Fix signature features before fine detail.

## 5. Tests and verification
- Add a `node:test` file next to the module: height within tolerance; all mesh bounds inside the footprint; `litMats` not empty; colliders inside the footprint; dispose releases every tracked resource.
- Run `bunx --bun tsc --noEmit` and `bun test` with the paths listed in CLAUDE.md.

## 6. Hand-off and report
Do not edit placement, lots, `coastalScenery.ts`, region data or other buildings. If the building should appear in the world, end by telling the user to run `danang-place-building` with the spec card. Report: files, spec card, views checked (angle and time of day), remaining differences from the photos, and what was not verified.