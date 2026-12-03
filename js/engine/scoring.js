// accuracy needed for each star rating (tune these as you like)
const THREE_STARS = 95;
const TWO_STARS = 80;

export function calculateAccuracy(totalKeys, mistakes) {
  if (totalKeys === 0) return 100;
  return Math.round(((totalKeys - mistakes) / totalKeys) * 100);
}

// finishing a lesson always earns at least one star
export function calculateStars(accuracy) {
  if (accuracy >= THREE_STARS) return 3;
  if (accuracy >= TWO_STARS) return 2;
  return 1;
}