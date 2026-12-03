const STORAGE_KEY = "i_made_someting_progress";

// read everything saved so far, or an empty object if nothing is there
function readAll() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text ? JSON.parse(text) : {};
  } catch (error) {
    return {};
  }
}

export function getProgress(lessonId) {
  return readAll()[lessonId] || null;
}

// keeps only the best result; returns true if it beat an earlier one
export function saveResult(lessonId, accuracy, stars) {
  const all = readAll();
  const old = all[lessonId];
  const better = !old || stars > old.stars || (stars === old.stars && accuracy > old.accuracy);

  if (better) {
    all[lessonId] = { stars, accuracy };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (error) {
      // storage can be blocked; the game still works, it just won't remember
    }
  }
  return old !== undefined && better;
}