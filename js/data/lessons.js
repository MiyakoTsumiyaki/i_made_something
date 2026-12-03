async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error("Could not load: " + path);
  }
  return await response.json();
}

export function loadLessonList() {
  return loadJson("lessons/index.json");
}

export function loadLesson(file) {
  return loadJson("lessons/" + file + ".json");
}