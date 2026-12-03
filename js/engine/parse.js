// split lesson code containing [[blanks]] into plain text + blank positions
export function parseCode(raw) {
  let text = "";
  const blanks = [];
  let blankStart = 0;
  let i = 0;
  while (i < raw.length) {
    if (raw.startsWith("[[", i)) {
      blankStart = text.length;
      i += 2;
    } else if (raw.startsWith("]]", i)) {
      blanks.push({ start: blankStart, end: text.length, attempts: 0 });
      i += 2;
    } else {
      text += raw[i];
      i++;
    }
  }
  return { text, blanks };
}

// every lesson becomes a list of steps; an old single-file lesson becomes one "type" step
export function getSteps(lesson) {
  if (lesson.steps) return lesson.steps;
  return [{ type: "type", file: lesson.filename, code: lesson.code }];
}