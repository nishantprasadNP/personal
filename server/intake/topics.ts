import type { Subject } from "../../shared/calendarSchema.ts";

/**
 * Small reviewed vocabulary for the five subjects. Each entry is a topic and the phrases that
 * point to it. Matching is deterministic: the same text always gives the same subject.
 */
const TOPICS: Record<Subject, Record<string, string[]>> = {
  Polity: {
    Constitution: ["constitution", "constitutional", "preamble", "fundamental right", "fundamental duties", "directive principle", "schedule of the constitution", "amendment", "article \\d+", "citizenship"],
    Federalism: ["federal", "federalism", "centre-state", "union and the states", "inter-state council", "finance commission", "seventh schedule", "state legislature", "governor"],
    Parliament: ["parliament", "lok sabha", "rajya sabha", "speaker", "money bill", "private member", "legislative", "ordinance", "prorogu", "no-confidence", "anti-defection"],
    Executive: ["president of india", "vice-president", "prime minister", "council of ministers", "cabinet", "attorney general", "comptroller and auditor"],
    Judiciary: ["supreme court", "high court", "judicial", "judiciary", "writ", "habeas corpus", "judge", "lok adalat", "tribunal"],
    "Local government": ["panchayat", "gram sabha", "municipal", "scheduled area", "fifth schedule", "sixth schedule", "pesa"],
    Governance: ["election commission", "electoral", "political part", "right to information", "e-governance", "citizens' charter", "civil service", "lokpal", "statutory bod", "accountability", "governance", "democracy", "liberty", "rule of law"],
  },
  Economics: {
    "Money and banking": ["reserve bank", "rbi", "repo", "monetary", "bank", "inflation", "liquidity", "money supply", "non-performing", "currency", "rupee", "interest rate", "nbfc", "digital payment"],
    "Public finance": ["fiscal", "budget", "tax", "gst", "public debt", "subsid", "disinvestment", "revenue expenditure", "deficit"],
    "Growth and employment": ["gdp", "gross domestic", "economic growth", "per capita", "unemployment", "employment", "poverty", "labour force", "demographic dividend", "human development"],
    "Trade and institutions": ["world bank", "imf", "international monetary fund", "wto", "world trade", "foreign exchange", "balance of payments", "export", "import", "fdi", "foreign direct", "tariff", "free trade"],
    Markets: ["bond", "stock", "share market", "equity", "sebi", "securities", "venture capital", "mutual fund", "treasury bill", "commercial paper", "derivative", "insurance"],
    "Agriculture economy": ["minimum support price", "msp", "food corporation", "public distribution", "agricultural market", "apmc", "farmer", "kisan", "food security", "food processing"],
    Industry: ["industrial", "msme", "manufactur", "infrastructure", "investment", "public-private", "start-up", "core industries"],
  },
  Geography: {
    "Physical geography": ["earthquake", "volcan", "plate tecton", "erosion", "landform", "tropic of", "latitude", "longitude", "equator", "solstice", "rotation of the earth", "rock", "glacier", "crust"],
    Climate: ["monsoon", "cyclone", "rainfall", "jet stream", "el nino", "atmosphere", "temperature", "western disturbance", "troposphere", "climate type", "westerlies", "trade winds"],
    "Water and rivers": ["river", "tributar", "dam", "reservoir", "ocean current", "strait", "lake", "delta", "groundwater", "irrigation", "ocean", "gulf"],
    "Places and maps": ["mountain", "hill range", "hills", "peak", "plateau", "pass", "port", "island", "desert", "border", "mediterranean", "valley"],
    "Resources and crops": ["coal", "mineral", "iron ore", "copper", "bauxite", "lithium", "soil", "crop", "cultivation", "cotton", "rice", "wheat", "coffee", "tea", "sugarcane", "millet", "rubber", "petroleum"],
    "Human geography": ["urbani[sz]ation", "migration", "census", "population density", "tribe", "waterway", "national highway"],
  },
  History: {
    "Ancient India": ["harappa", "indus valley", "vedic", "rigved", "maurya", "ashoka", "asoka", "gupta", "buddh", "jain", "sangam", "satavahana", "kushan", "chola", "pallava", "chalukya", "rashtrakuta", "harsha", "stupa"],
    "Medieval India": ["sultan", "mughal", "akbar", "aurangzeb", "vijayanagar", "bhakti", "sufi", "delhi sultanate", "maratha", "shivaji", "medieval", "ibadat"],
    "Modern India": ["british", "east india company", "governor-general", "viceroy", "indian national congress", "gandhi", "swadeshi", "non-cooperation", "civil disobedience", "quit india", "satyagraha", "home rule", "simon commission", "revolt of", "partition of bengal", "freedom movement", "freedom struggle", "nehru", "tilak", "ambedkar", "round table", "government of india act", "rowlatt", "cripps", "colonial", "zamindar", "ryotwari", "permanent settlement", "brahmo", "moderates"],
    "World history": ["world war", "french revolution", "industrial revolution", "decoloni[sz]ation", "cold war", "american revolution"],
    "Art and culture": ["temple", "inscription", "sculpture", "painting", "dance", "classical language", "musical", "architecture", "manuscript", "cave", "pottery", "poet", "ancient", "culture of india", "festival"],
  },
  Environment: {
    Biodiversity: ["biodivers", "species", "endangered", "iucn", "wildlife", "tiger reserve", "national park", "sanctuary", "biosphere", "flora", "fauna", "habitat", "mangrove", "coral", "extinct", "bird", "mammal", "turtle", "elephant", "insect"],
    Ecology: ["ecosystem", "ecolog", "food chain", "food web", "wetland", "ramsar", "forest", "nutrient cycle", "decompos", "photosynthe", "algae", "vegetation"],
    "Climate change": ["climate change", "global warming", "greenhouse", "carbon", "paris agreement", "unfccc", "ipcc", "methane", "kyoto", "net zero", "emission"],
    Pollution: ["pollut", "plastic", "waste", "air quality", "particulate", "pesticide", "bioremediation", "effluent", "ozone", "biodegrad"],
    "Environmental governance": ["environment", "environmental impact", "green tribunal", "forest rights", "wildlife protection", "cites", "organic farming", "sustainable development", "renewable", "solar", "disaster"],
  },
};

const RULES = Object.entries(TOPICS).flatMap(([subject, topics]) =>
  Object.entries(topics).map(([topic, words]) => ({
    subject: subject as Subject, topic, patterns: words.map((w) => new RegExp(`\\b${w}`, "gi")),
  })));

export interface Tag { subjects: Subject[]; topic: string; /** Several different phrases agree and no other subject is close. */ strong: boolean }

/** One clear subject, or two when both are strong. null means unclear: hold it, do not guess. */
export function tagTopic(text: string): Tag | null {
  const flat = text.replace(/-\n/g, "").replace(/\s+/g, " ");
  const subjects = new Map<Subject, number>();
  const topics: { topic: string; subject: Subject; hits: number }[] = [];
  for (const r of RULES) {
    // Different phrases count fully; repeats of one phrase add only a little.
    const hits = r.patterns.reduce((n, p) => { const c = flat.match(p)?.length ?? 0; return n + (c ? 1 + Math.min(c - 1, 2) * 0.25 : 0); }, 0);
    if (!hits) continue;
    subjects.set(r.subject, (subjects.get(r.subject) ?? 0) + hits);
    topics.push({ topic: r.topic, subject: r.subject, hits });
  }
  const ranked = [...subjects].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [first, second, third] = ranked;
  if (third && third[1] === first[1]) return null; // three-way tie
  const chosen = second && second[1] >= first[1] * 0.8 ? [first[0], second[0]] : [first[0]];
  const topic = topics.filter((t) => t.subject === chosen[0]).sort((a, b) => b.hits - a.hits)[0].topic;
  return { subjects: chosen, topic, strong: first[1] >= 2 && first[1] >= 2 * (second?.[1] ?? 0) };
}

/** The best topic inside a subject that is already known, or null. It never decides the subject itself. */
export function topicWithin(text: string, subject: Subject): string | null {
  const flat = text.replace(/-\n/g, "").replace(/\s+/g, " ");
  const found = RULES.filter((r) => r.subject === subject)
    .map((r) => ({ topic: r.topic, hits: r.patterns.filter((p) => flat.match(p)).length }))
    .sort((a, b) => b.hits - a.hits);
  return found[0]?.hits && found[0].hits > (found[1]?.hits ?? 0) ? found[0].topic : null;
}
