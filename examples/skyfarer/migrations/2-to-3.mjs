export function up(save) {
  const next = structuredClone(save);

  next.profile = {
    playerId: next.player.id,
    displayName: next.player.callsign
  };
  next.stats = {
    level: next.player.level
  };
  next.progress = {
    currentSector: next.world.sector,
    completedMissionIds: [...next.world.completedMissions]
  };
  next.inventory = next.inventory.map((entry) => ({
    ...entry,
    acquiredBy: entry.acquiredBy ?? "legacy-import"
  }));
  next.meta.migrationTrail = [...(next.meta.migrationTrail ?? []), 2];

  delete next.player;
  delete next.world;
  return next;
}
