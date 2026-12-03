const MODIFIERS = ["Ctrl", "Alt", "Shift"];

// "Ctrl+Shift+P" becomes ["Ctrl", "Shift", "P"]
export function shortcutParts(shortcut) {
  return shortcut.split("+");
}

export function isModifier(part) {
  return MODIFIERS.includes(part);
}

// does this key event match a normal key such as "N" or "Enter"?
function keyMatches(event, key) {
  if (key.length === 1) {
    const upper = key.toUpperCase();
    // event.code is the physical key, so it works with any keyboard layout
    if (upper >= "A" && upper <= "Z") return event.code === "Key" + upper;
    if (upper >= "0" && upper <= "9") return event.code === "Digit" + upper;
  }
  return event.key === key;
}

// is one part of a shortcut (like "Ctrl" or "N") currently pressed?
export function isPartPressed(event, part) {
  if (part === "Ctrl") return event.ctrlKey || event.metaKey;   // metaKey = Cmd on Mac
  if (part === "Alt") return event.altKey;
  if (part === "Shift") return event.shiftKey;
  return keyMatches(event, part);
}

// true when exactly the right modifiers are held and the main key was pressed
export function matchesShortcut(event, shortcut) {
  const parts = shortcutParts(shortcut);
  const mainKey = parts[parts.length - 1];

  for (const mod of MODIFIERS) {
    if (isPartPressed(event, mod) !== parts.includes(mod)) return false;
  }
  return keyMatches(event, mainKey);
}