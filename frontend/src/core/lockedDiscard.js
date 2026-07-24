export const canDiscardLockedTile = (lock, forcedTile, selectedTile) => (
  !lock || forcedTile == null || selectedTile === forcedTile
);
