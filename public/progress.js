// Sequência de dias e meta diária (guardadas neste aparelho).
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const goalMet = (day, goals) => !!day && day.seconds >= goals.minutes * 60 && day.phrases >= goals.phrases;

/** Dias seguidos com as metas batidas. Hoje ainda incompleto não zera a sequência. */
export function streak(days, today = new Date()) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!days[dayKey(d)]?.done) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[dayKey(d)]?.done) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
