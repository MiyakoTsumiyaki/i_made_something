import { loadLessonList, loadLesson } from "./data/lessons.js";
import { getProgress, saveResult } from "./data/progress.js";
import { calculateAccuracy, calculateStars } from "./engine/scoring.js";
import { parseCode, getSteps } from "./engine/parse.js";
import { shortcutParts, isModifier, isPartPressed, matchesShortcut } from "./engine/shortcuts.js";

const GAME_NAME = "i_made_someting";

const QTE_TYPES = ["create-file", "switch-file", "save"];
const QTE_LABELS = {
  "create-file": "Create a new file!",
  "switch-file": "Open a file!",
  "save": "Save your work!",
};
const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

// ---------- screens ----------
const screens = {
  title: document.querySelector("#title-screen"),
  menu: document.querySelector("#menu-screen"),
  game: document.querySelector("#game-screen"),
  results: document.querySelector("#results-screen"),
};

function showScreen(name) {
  for (const key in screens) {
    screens[key].classList.toggle("active", key === name);
  }
  if (name === "menu") renderMenu();
}

document.querySelector("#play-button").addEventListener("click", () => showScreen("menu"));
document.querySelector("#back-button").addEventListener("click", () => showScreen("title"));
document.querySelector("#menu-button").addEventListener("click", () => showScreen("menu"));
document.querySelector("#retry-button").addEventListener("click", () => startLesson(currentEntry));

// ---------- elements ----------
const editor = document.querySelector("#editor");
const gutter = document.querySelector("#gutter");
const tabbar = document.querySelector("#tabbar");
const titlebar = document.querySelector("#titlebar");
const stats = document.querySelector("#stats");

const qte = document.querySelector("#qte");
const qteLabel = document.querySelector("#qte-label");
const qteKeys = document.querySelector("#qte-keys");
const qteName = document.querySelector("#qte-name");
const qteTimer = document.querySelector("#qte-timer");
const qteTimerFill = document.querySelector("#qte-timer-fill");

const terminalBody = document.querySelector("#terminal-body");
const starsBox = document.querySelector("#stars");
const resultLine = document.querySelector("#result-line");

// ---------- state ----------
let lessonEntries = [];     // the list from lessons/index.json
let currentEntry = null;    // the menu entry being played (used by Retry)
let currentLesson = null;   // the loaded lesson JSON

let steps = [];             // the lesson as a list of steps
let stepIndex = 0;          // which step we are on
const openFiles = new Map();  // file name -> { target }, keeps the order they were opened
let activeFile = null;      // the file shown in the editor

// "shortcut" = waiting for a key combo, "typing" = typing on activeTarget, "none" = ignoring keys
let mode = "none";
let typingIsFileName = false;   // true while typing in the quick-open box
let activeTarget = null;        // the text the player is typing right now
let activeContainer = null;     // the element that shows activeTarget

let totalKeys = 0;
let mistakes = 0;
let qteTimeout = null;
let runId = 0;              // changes whenever a run ends, so old timers can tell they are stale

// ---------- lesson menu ----------
async function buildMenu() {
  lessonEntries = await loadLessonList();
  renderMenu();
}

function renderMenu() {
  const list = document.querySelector("#lesson-list");
  list.replaceChildren();

  for (const entry of lessonEntries) {
    const card = document.createElement("button");
    card.className = "lesson-card";

    const title = document.createElement("span");
    title.textContent = entry.title;

    const meta = document.createElement("span");
    meta.className = "lesson-meta";
    const level = entry.difficulty === 0 ? "tutorial" : "level " + entry.difficulty;
    meta.textContent = entry.language + " · " + level;

    const progress = getProgress(entry.id);
    const earned = progress ? progress.stars : 0;
    const starsText = document.createElement("span");
    starsText.className = "card-stars";
    starsText.textContent = "★".repeat(earned) + "☆".repeat(3 - earned);

    const right = document.createElement("span");
    right.className = "card-right";
    right.append(meta, starsText);

    card.append(title, right);
    card.addEventListener("click", () => startLesson(entry));
    list.appendChild(card);
  }
}

// ---------- starting and stopping a run ----------
async function startLesson(entry) {
  let lesson;
  try {
    lesson = await loadLesson(entry.file);
  } catch (error) {
    alert("Could not load this lesson. Is the local server running?");
    console.error(error);
    return;
  }

  stopRun();
  currentEntry = entry;
  currentLesson = lesson;

  steps = getSteps(lesson);
  stepIndex = 0;
  totalKeys = 0;
  mistakes = 0;
  openFiles.clear();
  activeFile = null;
  activeTarget = null;

  document.querySelector("#language").textContent = lesson.language;
  stats.textContent = "Accuracy: 100%";
  titlebar.textContent = GAME_NAME;
  renderTabs();
  drawEditor(null);
  hideQte();

  showScreen("game");
  if (document.activeElement) document.activeElement.blur();
  runStep();
}

// cancels everything that is still waiting to happen
function stopRun() {
  runId++;
  clearQteTimer();
  mode = "none";
}

// run fn after a delay, unless the run was stopped in the meantime
function later(fn, ms) {
  const id = runId;
  setTimeout(() => {
    if (id === runId) fn();
  }, ms);
}

// ---------- the step runner ----------
function runStep() {
  if (stepIndex >= steps.length) {
    finishLesson();
    return;
  }

  const step = steps[stepIndex];
  if (step.type === "type") {
    startTypeStep(step);
  } else if (QTE_TYPES.includes(step.type)) {
    startQteStep(step);
  } else {
    console.error("Unknown step type: " + step.type);
    nextStep();
  }
}

function nextStep() {
  stepIndex++;
  runStep();
}

function finishLesson() {
  mode = "none";
  hideQte();
  stats.textContent = "Done!";
  later(showResults, 600);
}

// ---------- typing targets ----------
// a "target" is a piece of text the player has to type, with one <span> per character
function makeTarget(text, blankList) {
  const target = {
    text: text,
    blanks: blankList,
    revealed: new Array(text.length).fill(false),
    chars: [],
    position: 0,
  };
  for (let k = 0; k < text.length; k++) {
    const span = document.createElement("span");
    span.textContent = text[k];
    span.className = idleClass(target, k);
    target.chars.push(span);
  }
  return target;
}

function blankAt(target, index) {
  return target.blanks.find((b) => index >= b.start && index < b.end);
}

// what an untyped character should look like right now
function idleClass(target, index) {
  if (!blankAt(target, index)) return "ghost";
  return target.revealed[index] ? "ghost" : "hidden";
}

function moveCursor() {
  if (!activeTarget) return;
  const old = activeContainer.querySelector(".current");
  if (old) old.classList.remove("current");
  if (activeTarget.position < activeTarget.chars.length) {
    activeTarget.chars[activeTarget.position].classList.add("current");
  }
}

function updateStats() {
  stats.textContent = "Accuracy: " + calculateAccuracy(totalKeys, mistakes) + "%";
}

function typeCharacter(typed) {
  const t = activeTarget;
  const expected = t.text[t.position];
  const blank = blankAt(t, t.position);
  totalKeys++;

  if (typed === expected) {
    t.chars[t.position].className = "correct";
    t.position++;
    // auto-indent: after a correct Enter, skip the leading spaces
    if (expected === "\n") {
      while (t.text[t.position] === " ") {
        t.chars[t.position].className = "correct";
        t.position++;
      }
    }
  } else if (blank && !t.revealed[t.position]) {
    // mistake in a hidden blank: reveal just this letter and stay put
    blank.attempts++;
    mistakes++;
    t.revealed[t.position] = true;
    t.chars[t.position].className = idleClass(t, t.position);
  } else {
    t.chars[t.position].className = "wrong";
    mistakes++;
    t.position++;
  }
}

function handleTypingKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key === "Backspace") {
    event.preventDefault();
    if (activeTarget.position > 0) {
      activeTarget.position--;
      activeTarget.chars[activeTarget.position].className =
        idleClass(activeTarget, activeTarget.position);
    }
  } else if (event.key === "Enter") {
    event.preventDefault();
    typeCharacter("\n");
  } else if (event.key.length === 1) {
    event.preventDefault();
    typeCharacter(event.key);
  } else {
    return;  // ignore Shift, Arrow keys, F5, etc.
  }

  moveCursor();
  updateStats();
  if (activeTarget.position >= activeTarget.chars.length) onTypingDone();
}

function onTypingDone() {
  mode = "none";
  if (typingIsFileName) {
    const step = steps[stepIndex];
    openFile(step.file);   // the tab appears and the editor switches to it
    const verb = step.type === "create-file" ? "Created " : "Opened ";
    completeQte(verb + step.file);
  } else {
    later(nextStep, 300);  // a short pause so the player sees the last letter
  }
}

// ---------- files and tabs ----------
function openFile(name) {
  if (!openFiles.has(name)) {
    openFiles.set(name, { target: null });
  }
  showFile(name);
}

function showFile(name) {
  activeFile = name;
  titlebar.textContent = name + " - " + GAME_NAME;
  renderTabs();
  drawEditor(openFiles.get(name).target);
}

function renderTabs() {
  tabbar.replaceChildren();
  for (const name of openFiles.keys()) {
    const tab = document.createElement("div");
    tab.className = name === activeFile ? "tab active" : "tab";
    tab.textContent = name;
    tabbar.appendChild(tab);
  }
}

function buildGutter(lineCount) {
  gutter.replaceChildren();
  for (let n = 1; n <= lineCount; n++) {
    const number = document.createElement("div");
    number.textContent = n;
    gutter.appendChild(number);
  }
}

// show a file's text in the editor (null means an empty file)
function drawEditor(target) {
  const text = target ? target.text : "";
  buildGutter(text.split("\n").length);
  editor.replaceChildren(...(target ? target.chars : []));
}

// ---------- "type" steps ----------
function startTypeStep(step) {
  openFile(step.file);   // if the file isn't open yet, it opens quietly

  const parsed = parseCode(step.code.join("\n"));
  const target = makeTarget(parsed.text, parsed.blanks);
  openFiles.get(step.file).target = target;
  drawEditor(target);

  hideQte();
  activeTarget = target;
  activeContainer = editor;
  typingIsFileName = false;
  mode = "typing";
  moveCursor();
}

// ---------- quick-time steps (create-file, switch-file, save) ----------
function startQteStep(step) {
  mode = "shortcut";
  typingIsFileName = false;
  showQte(step, null);
  startQteTimer(step);
}

function showQte(step, message) {
  qte.classList.add("active");
  qteLabel.textContent = message || step.label || QTE_LABELS[step.type];

  qteKeys.classList.remove("done");
  qteKeys.replaceChildren();
  const parts = shortcutParts(step.shortcut);
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) {
      const plus = document.createElement("span");
      plus.className = "qte-plus";
      plus.textContent = "+";
      qteKeys.appendChild(plus);
    }
    const cap = document.createElement("span");
    cap.className = "keycap";
    cap.dataset.part = parts[i];
    cap.textContent = parts[i];
    qteKeys.appendChild(cap);
  }

  qteName.classList.remove("active");
  qteName.replaceChildren();
}

function hideQte() {
  qte.classList.remove("active");
  clearQteTimer();
}

// light up the key caps that are being held down
function updateKeycaps(event, isDown) {
  for (const cap of qteKeys.querySelectorAll(".keycap")) {
    const part = cap.dataset.part;
    let pressed = isPartPressed(event, part);
    if (!isDown && !isModifier(part)) pressed = false;   // a released main key goes dark
    cap.classList.toggle("pressed", pressed);
  }
}

function handleShortcutKey(event) {
  const step = steps[stepIndex];
  updateKeycaps(event, true);

  if (MODIFIER_KEYS.includes(event.key)) return;       // just holding Ctrl, Alt or Shift
  if (/^F\d{1,2}$/.test(event.key)) return;            // leave F5, F12 and friends alone

  totalKeys++;
  if (matchesShortcut(event, step.shortcut)) {
    event.preventDefault();
    onShortcutDone(step);
  } else {
    mistakes++;
    updateStats();
  }
}

function onShortcutDone(step) {
  if (step.type === "save") {
    completeQte("Saved!");
    return;
  }

  // create-file and switch-file: now type the file name in the quick-open box
  mode = "typing";
  typingIsFileName = true;
  qteKeys.classList.add("done");
  qteLabel.textContent = "Type the file name";

  const target = makeTarget(step.file, []);
  activeTarget = target;
  activeContainer = qteName;
  qteName.classList.add("active");
  qteName.replaceChildren(...target.chars);
  moveCursor();
}

function completeQte(message) {
  mode = "none";
  clearQteTimer();
  qteLabel.textContent = message;
  later(() => {
    hideQte();
    nextStep();
  }, 400);
}

// optional countdown: a step can have "seconds": 15
function startQteTimer(step) {
  clearQteTimer();
  if (!step.seconds) {
    qteTimer.classList.remove("active");
    return;
  }

  qteTimer.classList.add("active");
  qteTimerFill.style.transition = "none";
  qteTimerFill.style.width = "100%";
  void qteTimerFill.offsetWidth;   // reading this makes the browser apply the reset above first
  qteTimerFill.style.transition = "width " + step.seconds + "s linear";
  qteTimerFill.style.width = "0%";

  qteTimeout = setTimeout(() => onQteTimeout(step), step.seconds * 1000);
}

function clearQteTimer() {
  clearTimeout(qteTimeout);
  qteTimeout = null;
}

// out of time: one mistake, and the step starts over
function onQteTimeout(step) {
  mistakes++;
  totalKeys++;
  updateStats();
  mode = "shortcut";
  typingIsFileName = false;
  showQte(step, "Too slow! Try again");
  startQteTimer(step);
}

// ---------- results screen ----------
function addTerminalLine(text, extraClass) {
  const line = document.createElement("div");
  line.className = "terminal-line " + extraClass;
  line.textContent = text;
  terminalBody.appendChild(line);
}

function showResults() {
  const accuracy = calculateAccuracy(totalKeys, mistakes);
  const stars = calculateStars(accuracy);

  // the mock terminal "runs" the program
  terminalBody.replaceChildren();
  if (currentLesson.command) {
    addTerminalLine("$ " + currentLesson.command, "prompt");
  }
  for (const line of currentLesson.output || []) {
    addTerminalLine(line, "");
  }

  starsBox.replaceChildren();
  for (let s = 1; s <= 3; s++) {
    const star = document.createElement("span");
    star.className = s <= stars ? "star earned" : "star";
    star.textContent = "★";
    starsBox.appendChild(star);
  }

  const improved = saveResult(currentEntry.id, accuracy, stars);

  const plural = mistakes === 1 ? "" : "s";
  let text = "Accuracy " + accuracy + "% · " + mistakes + " mistake" + plural;
  if (improved) text += " · New best!";
  resultLine.textContent = text;

  showScreen("results");
}

// ---------- keyboard ----------
document.addEventListener("keydown", (event) => {
  // only react while the game screen is showing
  if (!screens.game.classList.contains("active")) return;

  if (event.key === "Escape") {
    stopRun();
    hideQte();
    showScreen("menu");
    return;
  }

  if (mode === "shortcut") handleShortcutKey(event);
  else if (mode === "typing") handleTypingKey(event);
});

document.addEventListener("keyup", (event) => {
  if (mode === "shortcut") updateKeycaps(event, false);
});

buildMenu();