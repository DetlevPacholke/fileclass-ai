// Feste, nachvollziehbare Regeln. Verglichen werden ganze Wörter, nicht Wortteile.
export const LEVELS = ["Öffentlich", "Intern", "Vertraulich", "Streng vertraulich"];
export const NONE = "Nicht klassifiziert";
export const rank = (level) => LEVELS.indexOf(level) + 1;

export const DEFAULT_TERMS = {
  "Streng vertraulich": ["streng vertraulich", "geheim", "strictly confidential", "highly confidential", "top secret", "secret", "restricted"],
  Vertraulich: ["vertraulich", "confidential"],
  Intern: ["intern", "nur für den internen gebrauch", "internal", "internal use only", "nichtöffentlich"],
  Öffentlich: ["öffentlich", "public"],
};
const NEGATIONS = new Set(["nicht", "non", "not", "kein", "keine", "no", "un"]);
const ENDINGS = ["", "e", "er", "es", "en", "em"];

export function words(text) {
  return String(text ?? "").normalize("NFC")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").toLowerCase()
    .replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss")
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function hits(tokens, term) {
  const parts = words(term), found = [];
  if (!parts.length) return found;
  for (let i = 0; i + parts.length <= tokens.length; i += 1) {
    if (parts.every((part, k) => ENDINGS.some((ending) => tokens[i + k] === part + ending))) found.push(NEGATIONS.has(tokens[i - 1]));
  }
  return found;
}

export function levelFromText(text, terms = DEFAULT_TERMS) {
  const tokens = words(text);
  let best = "";
  for (const level of LEVELS) {
    for (const term of terms[level] || []) {
      for (const negated of hits(tokens, term)) {
        // „nicht öffentlich“ bedeutet mindestens intern, andere Verneinungen sagen nichts aus
        const result = !negated ? level : level === "Öffentlich" ? "Intern" : "";
        if (rank(result) > rank(best)) best = result;
      }
    }
  }
  return best;
}

export function classify({ name, folders = [], label = "", labelId = "" }, { terms = DEFAULT_TERMS, labels = {} } = {}) {
  if (label || labelId) {
    const mapped = labels[label] || labels[labelId] || levelFromText(label, terms);
    if (mapped) return { level: mapped, source: "Vertraulichkeitslabel" };
  }
  const own = levelFromText(name.replace(/\.[^.]+$/, ""), terms);
  if (own) return { level: own, source: "Regel: Dateiname" };
  for (const folder of [...folders].reverse()) {
    const level = levelFromText(folder, terms);
    if (level) return { level, source: "Regel: Ordner" };
  }
  return { level: NONE, source: "Keine" };
}

// broad: [{ group, write, wide }] – wide steht für „Jeder“ und ähnlich große Gruppen
export function riskScore(level, broad = []) {
  const base = { "Streng vertraulich": 75, Vertraulich: 55, Intern: 25, Öffentlich: 5 }[level] ?? 35;
  let extra = 0;
  for (const item of broad) {
    if (item.write) extra = Math.max(extra, item.wide ? 30 : 15);
    else if (level !== "Öffentlich") extra = Math.max(extra, item.wide ? 20 : 5);
  }
  return Math.min(100, base + extra);
}
