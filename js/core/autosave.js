let KEY = "bb2";

export function useDraftKey(key) {
  KEY = key;
}

export function saveDraft(getData) {
  try {
    localStorage[KEY] = JSON.stringify(getData());
    return true;
  } catch (x) {
    return false;
  }
}

// Throws if nothing usable is stored.
export const loadDraft = () => {
  const value = localStorage.getItem(KEY);
  if (value === null) throw new Error("No saved program.");
  return JSON.parse(value);
};

export function backupDraft() {
  try {
    const value = localStorage.getItem(KEY);
    if (value) localStorage.setItem(KEY + "-backup", value);
  } catch (x) {}
}
