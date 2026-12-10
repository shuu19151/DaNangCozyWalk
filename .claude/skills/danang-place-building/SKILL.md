# Place a building in the world (Đà Nẵng Cozy Walk)

Use when placing, moving, rotating, replacing or removing a building. This skill does NOT model the building (`danang-build-building` does). Never edit a builder's internals to make it fit a lot: change the lot, the pose, or the options the builder declares. Read `CLAUDE.md` first if you have not this session. Talk to the user in Vietnamese.

## Frames and pose
- World: +X north, +Z east, about 1 unit = 1 m.
- Building local frame: origin at footprint centre on the ground, front = local +Z, width along local X.
- Pose = `{ x, z, yaw }`. A Three.js rotation of yaw theta about Y sends the local front (+Z) to the world direction (sin theta, cos theta) in (x, z): theta = 0 faces +Z (east), pi/2 faces +X (north), pi faces -Z (west), 3pi/2 faces -X (south). Confirm the mapping with a visible check in the game, not only on paper.
- At 90 or 270 degrees the footprint (w, d) becomes (d, w). Local colliders rotate and translate with the same pose.

## 1. Intake
Ask only what the repo cannot answer, in one batch.
1. Which building module, and its `<NAME>_SPEC` / spec card.
2. Target: lot bounds, or an anchor (coordinates, or "next to X").
3. Facing: which world direction the facade should face, and what the player sees from the street. Convert to yaw yourself and restate it in words for the user to confirm.
4. Replace, remove or move: which existing buildings may go. May roads, side streets, sidewalks or props move? Default: no.
5. Clearances: from street edges (default at least 3 m) and from neighbours (default at least 2 m).
6. Landmark ID and map visibility, if any.
Do NOT ask about the building's design.

## 2. Dry run before editing
- Compute the world footprint from spec and pose.
- Run `placement.tryPlace` / `conflictsOf`. List every conflict as a pair with names and bounds (building, side street, sidewalk, planters, avenue, shophouse, and so on).
- If it does not fit, give 2-3 options with concrete numbers (shrink within the builder's options, shift the pose, replace a neighbour, move a street) and recommend one. Never delete or move anything the user did not authorise. Wait for a decision when the options differ materially.

## 3. Apply
- Keep pose maths pure: a helper in `placement.ts` that maps spec + pose to the world footprint, AABB and colliders, with a unit test that includes the 90-degree swap.
- In the scene file, instantiate the builder, set `group.position` and `rotation.y`, transform colliders to world space, and register walk surfaces and obstacles in `src/data/avenue*.ts`, not in engine code.
- When removing or replacing a building, grep every reference (region data, minimap, landmarks, `worldMap`, avenue walk surfaces and obstacles, tests, saves) and clean them up. Leave no dead IDs.
- Landmarks are referenced by ID. If the persisted map projection or grid changes, or landmark IDs disappear, bump the `dn_ha_world_map_v*` version, keep loaders tolerant of missing or corrupt storage, and make sure a saved tracked ID that no longer exists cannot crash anything.
- Resources of a replaced building are released through the rig's `dispose()`.

## 4. Verify
- `bunx --bun tsc --noEmit` and `bun test` with the paths in CLAUDE.md.
- `tryPlace` succeeds and `conflictsOf` is empty.
- In game (`bun run dev`, `/?autostart=1`): the building appears, the front faces the intended street, the player cannot walk through it, nothing odd is left where a removed building stood. Also check `?nobuildings`, day and night, low quality, and the minimap and world map.

## 5. Report
Pose (x, z, yaw) and world footprint bounds; what was removed or moved; files changed; map or save changes; what was and was not verified.