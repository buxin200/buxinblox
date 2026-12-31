// Finds the model behind a drawn object without loading any model files.
export const boardModels = new WeakMap();
export const sensorModels = new WeakMap();
export const ultrasonicModels = new WeakMap();
export const electronicsModels = new WeakMap();

export function findBoards(root) {
  const found = [];
  root?.traverse((o) => {
    if (boardModels.has(o)) found.push(boardModels.get(o));
  });
  return found;
}
