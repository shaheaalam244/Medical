import crypto from 'node:crypto';
import { env } from '../config/env.js';

export type TranslationMode = 'translate' | 'transliterate' | 'hours';
type TranslationStatus = 'ready' | 'review_needed' | 'unavailable' | 'translating';

export interface ITranslationMeta {
  sourceHash: string;
  status: TranslationStatus;
  translatedAt: Date | null;
  provider: string;
  manualOverride: boolean;
}

export type TranslationMetaMap = Record<string, ITranslationMeta>;

const PHRASE_DICTIONARY: Record<string, string> = {
  'find medicines': 'अपने नज़दीक',
  'near you.': 'दवाइयाँ खोजें।',
  'medicine name or salt': 'दवा का नाम या साल्ट लिखें',
  'vitamins & supplements': 'विटामिन और सप्लीमेंट्स',
  'diabetes care': 'डायबिटीज केयर',
  'baby care': 'बेबी केयर',
  'first aid': 'फर्स्ट एड',
  'personal care': 'पर्सनल केयर',
  'pain relief': 'दर्द निवारक',
  'daily, 9 am – 9 pm': 'प्रतिदिन, सुबह 9:00 – रात 9:00',
  'daily, 9 am - 9 pm': 'प्रतिदिन, सुबह 9:00 – रात 9:00',
  'open 24 hours': '24 घंटे खुला',
  '24 hours': '24 घंटे',
  'closed': 'बंद',
  'please bring a valid prescription for prescription medicines. medicine prices and availability may change. contact the store before visiting to confirm current stock.':
    'कृपया प्रिस्क्रिप्शन दवाओं के लिए वैध पर्चा साथ लाएं। दवा की कीमतें और उपलब्धता बदल सकती हैं। स्टोर आने से पहले वर्तमान स्टॉक की पुष्टि के लिए संपर्क करें।',
};

const WORD_TRANSLIT_MAP: Record<string, string> = {
  medical: 'मेडिकल',
  store: 'स्टोर',
  pharmacy: 'फार्मेसी',
  chemist: 'केमिस्ट',
  druggist: 'ड्रगिस्ट',
  health: 'हेल्थ',
  care: 'केयर',
  clinic: 'क्लिनिक',
  hospital: 'हॉस्पिटल',
  medicos: 'मेडिकोज़',
  ansari: 'अंसारी',
  neem: 'नीम',
  rajesh: 'राजेश',
  kumar: 'कुमार',
  verma: 'वर्मा',
  sharma: 'शर्मा',
  singh: 'सिंह',
  gupta: 'गुप्ता',
  khan: 'खान',
  ahmad: 'अहमद',
  farhan: 'फरहान',
  raghavendra: 'राघवेंद्र',
  gomti: 'गोमती',
  nagar: 'नगर',
  lucknow: 'लखनऊ',
  uttar: 'उत्तर',
  pradesh: 'प्रदेश',
  kanpur: 'कानपुर',
  varanasi: 'वाराणसी',
  prayagraj: 'प्रयागराज',
  agra: 'आगरा',
  noida: 'नोएडा',
  patrakarpuram: 'पत्रकारपुरम',
  crossing: 'क्रॉसिंग',
  road: 'रोड',
  marg: 'मार्ग',
  street: 'स्ट्रीट',
  lane: 'लेन',
  sector: 'सेक्टर',
  block: 'ब्लॉक',
  market: 'मार्केट',
  chowk: 'चौक',
  bazar: 'बाज़ार',
  bazaar: 'बाज़ार',
  shop: 'दुकान',
  floor: 'मंज़िल',
  ground: 'भूतल',
  city: 'सिटी',
  station: 'स्टेशन',
  bus: 'बस',
  stand: 'स्टैंड',
  railway: 'रेलवे',
  gate: 'गेट',
  temple: 'मंदिर',
  mandir: 'मंदिर',
  masjid: 'मस्जिद',
  chauraha: 'चौराहा',
  colony: 'कॉलोनी',
  vihar: 'विहार',
  enclave: 'एन्क्लेव',
  apartments: 'अपार्टमेंट्स',
  plaza: 'प्लाज़ा',
  complex: 'कॉम्प्लेक्स',
  center: 'सेंटर',
  centre: 'सेंटर',
  main: 'मुख्य',
  new: 'न्यू',
  old: 'ओल्ड',
  east: 'पूर्व',
  west: 'पश्चिम',
  north: 'उत्तर',
  south: 'दक्षिण',
  india: 'इंडिया',
};

const cache = new Map<string, { text: string; provider: string; ts: number }>();
const inFlight = new Map<string, Promise<{ text: string; provider: string; ok: boolean }>>();

function hashSourceText(text: string): string {
  return crypto.createHash('sha256').update(text.trim()).digest('hex');
}

function transliterateWordToDevanagari(word: string): string {
  const lower = word.toLowerCase();
  if (WORD_TRANSLIT_MAP[lower]) return WORD_TRANSLIT_MAP[lower];
  if (/^\d+$/.test(word) || /^[^a-zA-Z]+$/.test(word)) return word;

  const cons: Record<string, string> = {
    kh: 'ख', gh: 'घ', ch: 'च', jh: 'झ', th: 'थ', dh: 'ध', ph: 'फ', bh: 'भ', sh: 'श',
    k: 'क', g: 'ग', c: 'क', j: 'ज', t: 'ट', d: 'ड', n: 'न', p: 'प', b: 'ब', m: 'म',
    y: 'य', r: 'र', l: 'ल', v: 'व', w: 'व', s: 'स', h: 'ह', f: 'फ', z: 'ज़', q: 'क', x: 'क्स',
  };
  const matra: Record<string, string> = {
    aa: 'ा', ee: 'ी', oo: 'ू', ai: 'ै', au: 'ौ', ou: 'ौ',
    a: 'ा', e: 'े', i: 'ि', o: 'ो', u: 'ु',
  };
  const indepVowel: Record<string, string> = {
    aa: 'आ', ee: 'ई', oo: 'ऊ', ai: 'ऐ', au: 'औ',
    a: 'अ', e: 'ए', i: 'इ', o: 'ओ', u: 'उ',
  };

  let out = '';
  let i = 0;
  let prevCons = false;

  while (i < lower.length) {
    const two = lower.slice(i, i + 2);
    const one = lower[i];

    if (cons[two]) {
      if (prevCons) out += '्';
      out += cons[two];
      prevCons = true;
      i += 2;
      continue;
    }
    if (cons[one]) {
      if (prevCons) out += '्';
      out += cons[one];
      prevCons = true;
      i += 1;
      continue;
    }

    if (matra[two] && prevCons) {
      out += matra[two];
      prevCons = false;
      i += 2;
      continue;
    }
    if (indepVowel[two] && !prevCons) {
      out += indepVowel[two];
      prevCons = false;
      i += 2;
      continue;
    }
    if (matra[one] && prevCons) {
      if (one !== 'a' || i === lower.length - 1) {
        out += one === 'a' && i === lower.length - 1 ? 'ा' : one === 'a' ? '' : matra[one];
      }
      prevCons = false;
      i += 1;
      continue;
    }
    if (indepVowel[one] && !prevCons) {
      out += indepVowel[one];
      prevCons = false;
      i += 1;
      continue;
    }
    prevCons = false;
    out += one;
    i += 1;
  }

  return out;
}

function transliterateProperText(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  // Handle "Near X" / "Opposite X" / "Behind X" cleanly
  const nearMatch = trimmed.match(/^near\s+(.+)$/i);
  if (nearMatch) {
    return `${transliterateProperText(nearMatch[1])} के पास`;
  }
  const oppMatch = trimmed.match(/^(?:opp\.?|opposite)\s+(.+)$/i);
  if (oppMatch) {
    return `${transliterateProperText(oppMatch[1])} के सामने`;
  }
  const behindMatch = trimmed.match(/^behind\s+(.+)$/i);
  if (behindMatch) {
    return `${transliterateProperText(behindMatch[1])} के पीछे`;
  }

  return trimmed
    .split(/(\s+|[,./()-]+)/)
    .map((part) => {
      if (!part || /^[\s,./()-]+$/.test(part)) return part;
      if (/^[a-zA-Z]+$/.test(part)) return transliterateWordToDevanagari(part);
      return part;
    })
    .join('');
}

function translateOpeningHours(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const dictHit = PHRASE_DICTIONARY[trimmed.toLowerCase()];
  if (dictHit) return dictHit;

  const res = trimmed
    .replace(/\bDaily\b/gi, 'प्रतिदिन')
    .replace(/\bMon(?:day)?\b/gi, 'सोमवार')
    .replace(/\bTue(?:sday)?\b/gi, 'मंगलवार')
    .replace(/\bWed(?:nesday)?\b/gi, 'बुधवार')
    .replace(/\bThu(?:rsday)?\b/gi, 'गुरुवार')
    .replace(/\bFri(?:day)?\b/gi, 'शुक्रवार')
    .replace(/\bSat(?:urday)?\b/gi, 'शनिवार')
    .replace(/\bSun(?:day)?\b/gi, 'रविवार')
    .replace(/\bOpen 24 Hours\b/gi, '24 घंटे खुला')
    .replace(/\bClosed\b/gi, 'बंद')
    .replace(/(\d{1,2}(?::\d{2})?)\s*AM\b/gi, 'सुबह $1')
    .replace(/(\d{1,2}(?::\d{2})?)\s*PM\b/gi, 'रात $1');
  return res;
}

function protectTokens(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(
    /(https?:\/\/\S+|[\w.+-]+@[\w.-]+\.\w+|\+?\d[\d\s-]{6,}\d|\b\d+(?:\.\d+)?\s*(?:mg|ml|mcg|g|kg|iu|%)\b|₹\s?\d[\d,.]*|\b\d{6}\b)/gi,
    (match) => {
      const idx = tokens.length;
      tokens.push(match);
      return `__TOK_${idx}__`;
    }
  );
  return { masked, tokens };
}

function restoreTokens(text: string, tokens: string[]): string {
  return text.replace(/__TOK_(\d+)__/g, (_m, idx) => tokens[Number(idx)] ?? '');
}

async function callExternalProvider(
  text: string
): Promise<{ text: string; provider: string } | null> {
  if (!env.TRANSLATION_ENABLED || env.TRANSLATION_PROVIDER === 'none') return null;

  const provider =
    env.TRANSLATION_PROVIDER === 'auto'
      ? env.TRANSLATION_API_URL
        ? 'libretranslate'
        : 'mymemory'
      : env.TRANSLATION_PROVIDER;

  const attemptOnce = async (): Promise<{ text: string; provider: string } | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      if (provider === 'libretranslate') {
        const base = env.TRANSLATION_API_URL || 'https://libretranslate.com/translate';
        const res = await fetch(base, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            q: text,
            source: 'en',
            target: 'hi',
            format: 'text',
            ...(env.TRANSLATION_API_KEY ? { api_key: env.TRANSLATION_API_KEY } : {}),
          }),
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { translatedText?: string };
        if (json.translatedText && json.translatedText.trim()) {
          return { text: json.translatedText.trim(), provider: 'libretranslate' };
        }
        return null;
      }

      if (provider === 'mymemory') {
        const base = env.TRANSLATION_API_URL || 'https://api.mymemory.translated.net/get';
        const url = new URL(base);
        url.searchParams.set('q', text);
        url.searchParams.set('langpair', 'en|hi');
        if (env.TRANSLATION_API_KEY) url.searchParams.set('key', env.TRANSLATION_API_KEY);
        const res = await fetch(url.toString(), { signal: controller.signal });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          responseStatus?: number;
          quotaFinished?: boolean;
          responseData?: { translatedText?: string };
        };
        const out = json.responseData?.translatedText?.trim();
        if (
          json.quotaFinished ||
          res.status === 429 ||
          (out && /MYMEMORY WARNING/i.test(out))
        ) {
          return null;
        }
        if (json.responseStatus === 200 && out && out.toLowerCase() !== text.toLowerCase()) {
          return { text: out, provider: 'mymemory' };
        }
        return null;
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  return (await attemptOnce()) || (await attemptOnce());
}

export async function translateEnglishToHindi(
  sourceText: string,
  mode: TranslationMode = 'translate'
): Promise<{ text: string; provider: string; ok: boolean }> {
  const trimmed = sourceText.trim();
  if (!trimmed) return { text: '', provider: 'none', ok: true };

  // Already Devanagari? Preserve as-is
  if (/[\u0900-\u097F]/.test(trimmed) && !/[a-zA-Z]{3,}/.test(trimmed)) {
    return { text: trimmed, provider: 'native', ok: true };
  }

  const dictHit = PHRASE_DICTIONARY[trimmed.toLowerCase()];
  if (dictHit) {
    return { text: dictHit, provider: 'dictionary', ok: true };
  }

  if (mode === 'transliterate') {
    return { text: transliterateProperText(trimmed), provider: 'transliterator', ok: true };
  }

  if (mode === 'hours') {
    return { text: translateOpeningHours(trimmed), provider: 'dictionary', ok: true };
  }

  const key = `${hashSourceText(trimmed)}:${mode}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
    return { text: cached.text, provider: cached.provider, ok: true };
  }

  const pending = inFlight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const { masked, tokens } = protectTokens(trimmed);
    const ext = await callExternalProvider(masked);
    if (ext) {
      const restored = restoreTokens(ext.text, tokens);
      cache.set(key, { text: restored, provider: ext.provider, ts: Date.now() });
      return { text: restored, provider: ext.provider, ok: true };
    }
    return { text: '', provider: 'none', ok: false };
  })();

  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    inFlight.delete(key);
  }
}

export async function syncBilingualField(opts: {
  sourceText: string;
  currentHindi?: string;
  incomingHindi?: string;
  meta?: ITranslationMeta;
  mode?: TranslationMode;
  forceRegenerate?: boolean;
  resetOverride?: boolean;
}): Promise<{ hindi: string; meta: ITranslationMeta }> {
  const source = (opts.sourceText || '').trim();
  const mode = opts.mode || 'translate';

  if (!source) {
    return {
      hindi: '',
      meta: {
        sourceHash: '',
        status: 'ready',
        translatedAt: null,
        provider: 'none',
        manualOverride: false,
      },
    };
  }

  const newHash = hashSourceText(source);
  const existingMeta = opts.meta;
  const currentHi = (opts.currentHindi || '').trim();
  const incomingHi = typeof opts.incomingHindi === 'string' ? opts.incomingHindi.trim() : undefined;

  // Explicit manual edit from Hindi Preview
  if (
    incomingHi !== undefined &&
    incomingHi !== currentHi &&
    !opts.forceRegenerate &&
    !opts.resetOverride
  ) {
    return {
      hindi: incomingHi,
      meta: {
        sourceHash: newHash,
        status: 'ready',
        translatedAt: new Date(),
        provider: 'manual',
        manualOverride: true,
      },
    };
  }

  // English unchanged and valid Hindi exists and not forcing regeneration
  if (
    !opts.forceRegenerate &&
    !opts.resetOverride &&
    existingMeta?.sourceHash === newHash &&
    currentHi
  ) {
    return { hindi: currentHi, meta: existingMeta };
  }

  // English changed while manualOverride was active -> preserve manual Hindi, flag review_needed
  if (
    !opts.forceRegenerate &&
    !opts.resetOverride &&
    existingMeta?.manualOverride &&
    currentHi &&
    existingMeta.sourceHash !== newHash
  ) {
    return {
      hindi: currentHi,
      meta: {
        ...existingMeta,
        status: 'review_needed',
      },
    };
  }

  // Automatic translation / transliteration
  const result = await translateEnglishToHindi(source, mode);
  if (result.ok && result.text) {
    return {
      hindi: result.text,
      meta: {
        sourceHash: newHash,
        status: 'ready',
        translatedAt: new Date(),
        provider: result.provider,
        manualOverride: false,
      },
    };
  }

  return {
    hindi: currentHi,
    meta: {
      sourceHash: newHash,
      status: 'unavailable',
      translatedAt: existingMeta?.translatedAt || null,
      provider: 'none',
      manualOverride: false,
    },
  };
}
