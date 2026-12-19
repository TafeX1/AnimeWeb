/**
 * Global Anime Community — Client/Edge Content Moderation Utilities
 *
 * Aligns strictly with `public.moderation_logs` in `supabase/schema.sql`:
 *   columns: event_type, actor_id, target_user_id, snippet, reason
 *   event_type values:
 *     'ai_block' | 'report_created' | 'comment_removed' |
 *     'live_msg_removed' | 'user_strike' | 'mod_assigned' | 'appeal'
 */

export const MODERATION_EVENT_TYPES = Object.freeze([
  'ai_block',
  'report_created',
  'comment_removed',
  'live_msg_removed',
  'user_strike',
  'mod_assigned',
  'appeal',
]);

const MAX_SNIPPET_LENGTH = 200;
const DEFAULT_MAX_CONTENT_LENGTH = 2000;

// Invisible / zero-width / bidirectional control characters
const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

// Arabic tashkeel (diacritics) + tatweel (kashida U+0640)
const ARABIC_DIACRITICS_AND_TATWEEL_RE = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;

// Separators commonly inserted between characters to evade filters (e.g. f.u.c.k, ع-ب-ي-ط)
const INTRA_TOKEN_SEPARATORS_RE = /[._\-*~`'+\\/•·‧,;:?"'()[\]{}<>]+/g;

const ARABIC_LETTER_MAP = {
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ٱ': 'ا',
  'ى': 'ي',
  'ی': 'ي',
  'ئ': 'ي',
  'ؤ': 'و',
  'ة': 'ه',
  'ە': 'ه',
  'ک': 'ك',
};

const LEETSPEAK_MAP = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '0': 'o',
  '$': 's',
  '5': 's',
  '7': 't',
  '8': 'b',
};

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;
const LETTER_OR_LEET_SYMBOL_RE = /[a-z@$!|]/;

/**
 * Normalizes a single whitespace-delimited token:
 * - Strips intra-token separators
 * - Applies leetspeak mapping only when the token contains Latin letters or leetspeak symbols
 *   (preserves pure numbers such as "10" or "2026")
 */
function normalizeToken(token) {
  // Strip trailing exclamation punctuation so "10/10!" or "cool!" does not get a trailing "i"
  let cleaned = token.replace(/!+$/g, '').replace(INTRA_TOKEN_SEPARATORS_RE, '');
  if (!cleaned) return '';

  if (!ARABIC_CHAR_RE.test(cleaned) && LETTER_OR_LEET_SYMBOL_RE.test(cleaned)) {
    cleaned = cleaned.replace(/[a-z0-9@$!|]/g, (ch) => LEETSPEAK_MAP[ch] ?? ch);
  }

  return cleaned;
}

/**
 * Normalizes user input for consistent moderation matching:
 * 1. NFKC Unicode normalization + invisible character removal
 * 2. Arabic diacritics (tashkeel) and tatweel removal
 * 3. Arabic letter unification (أ إ آ ٱ -> ا, ى -> ي, ة -> ه, ؤ -> و, ئ -> ي)
 * 4. Separator stripping & Latin leetspeak decoding
 * 5. Repeated-character collapsing (e.g. "عبيييييط" -> "عبيط", "fuuuuuck" -> "fuck")
 *
 * @param {string} input
 * @returns {string}
 */
export function normalizeText(input) {
  if (input === null || input === undefined) return '';

  let text = String(input)
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(ARABIC_DIACRITICS_AND_TATWEEL_RE, '')
    .toLowerCase();

  // Unify Arabic character variants
  text = text.replace(/[أإآٱىیئؤةەک]/g, (ch) => ARABIC_LETTER_MAP[ch] ?? ch);

  // Normalize tokens separated by whitespace
  const tokens = text
    .split(/\s+/)
    .map(normalizeToken)
    .filter(Boolean);

  text = tokens.join(' ');

  // Collapse repeated Arabic characters (2+ -> 1, e.g. "عبيييييط" / "عبييط" -> "عبيط")
  text = text.replace(/([\u0621-\u064A])\1+/g, '$1');

  // Collapse repeated Latin characters (3+ -> 1, e.g. "fuuuuuck" -> "fuck", while keeping "ass"/"hell")
  text = text.replace(/([a-z])\1{2,}/g, '$1');

  return text.trim();
}

/**
 * Joins runs of 3+ single-letter tokens (e.g. "ع ب ي ط" -> "عبيط", "f u c k" -> "fuck")
 * without merging normal multi-letter words.
 */
function collapseSpacedSingleLetters(normalized) {
  return normalized.replace(
    /(?:^|\s)([\p{L}])(?:\s+[\p{L}]){2,}(?=\s|$)/gu,
    (match) => ` ${match.replace(/\s+/g, '')} `
  ).trim();
}

/**
 * Aggressively collapses any 2+ repeated characters in long tokens for fallback matching
 * (catches 2-char Latin evasion like "biitch" or "fuuck").
 */
function squeezeAllRepeats(normalized) {
  return normalized.replace(/([\p{L}])\1+/gu, '$1');
}

const RAW_BLOCK_RULES = [
  // Threats & Self-Harm
  {
    category: 'threat',
    reason: 'Threatening violence or encouraging self-harm is not allowed.',
    terms: [
      'kill yourself',
      'kys',
      'go die',
      'i will kill you',
      'gonna kill you',
      'اقتل نفسك',
      'انتحر',
      'هقتلك',
      'هدبحك',
      'اموتك',
    ],
  },
  // Hate speech / slurs
  {
    category: 'hate_speech',
    reason: 'Hate speech and discriminatory slurs are prohibited.',
    terms: [
      'nigger',
      'nigga',
      'faggot',
      'fag',
      'retard',
      'retarded',
      'tranny',
      'chink',
      'kike',
      'متخلف',
      'معتوه',
    ],
  },
  // Severe profanity & personal insults (Arabic + English)
  {
    category: 'profanity',
    reason: 'Abusive language, profanity, or personal insults are not permitted.',
    terms: [
      'fuck',
      'fucking',
      'fucker',
      'motherfucker',
      'shit',
      'bullshit',
      'bitch',
      'bitches',
      'asshole',
      'bastard',
      'dickhead',
      'cunt',
      'whore',
      'slut',
      'cocksucker',
      'عبيط',
      'عبيطه',
      'حقير',
      'حقيره',
      'سافل',
      'سافله',
      'منحط',
      'منحطه',
      'قذر',
      'قذره',
      'وسخ',
      'وسخه',
      'زباله',
      'احمق',
      'حمقاء',
      'تفو',
      'يلعن',
      'شرموط',
      'شرموطه',
      'عاهر',
      'عاهره',
      'خول',
      'منيوك',
      'متناك',
      'كسمك',
      'كس امك',
      'ابن الكلب',
      'ابن الحرام',
      'يا كلب',
      'انت كلب',
      'يا حمار',
      'انت حمار',
      'يا حيوان',
      'انت حيوان',
      'يا غبي',
      'انت غبي',
    ],
  },
];

// Pre-compile normalized rules for fast matching
const COMPILED_RULES = RAW_BLOCK_RULES.map((rule) => ({
  category: rule.category,
  reason: rule.reason,
  entries: rule.terms.map((term) => {
    const norm = normalizeText(term);
    return {
      norm,
      squeezed: squeezeAllRepeats(norm),
      isPhrase: norm.includes(' '),
    };
  }),
}));

const USER_MESSAGES = {
  empty: {
    en: 'Message cannot be empty.',
    ar: 'لا يمكن إرسال رسالة فارغة.',
  },
  too_long: {
    en: 'Message exceeds the maximum allowed length.',
    ar: 'تتجاوز الرسالة الحد الأقصى للطول المسموح به.',
  },
  threat: {
    en: 'Your message was blocked because it contains threats or self-harm content.',
    ar: 'تم حظر رسالتك لأنها تحتوي على تهديدات أو تحريض على إيذاء النفس.',
  },
  hate_speech: {
    en: 'Your message was blocked because it contains hate speech or slurs.',
    ar: 'تم حظر رسالتك لأنها تحتوي على خطاب كراهية أو ألفاظ مسيئة.',
  },
  profanity: {
    en: 'Your message was blocked by automated moderation due to profanity or personal insults.',
    ar: 'تم حظر رسالتك بواسطة المراقبة التلقائية لاحتوائها على ألفاظ نابية أو إساءة شخصية.',
  },
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(haystack, term) {
  if (!haystack || !term) return false;
  // Unicode-aware boundary match so substrings inside unrelated words are not flagged
  const pattern = new RegExp(`(?:^|\\s)${escapeRegex(term)}(?:\\s|$)`, 'u');
  return pattern.test(haystack);
}

/**
 * Truncates text safely for `moderation_logs.snippet`.
 *
 * @param {string} text
 * @param {number} [maxLength=200]
 * @returns {string}
 */
export function buildModerationSnippet(text, maxLength = MAX_SNIPPET_LENGTH) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 3))}...`;
}

/**
 * Builds a row payload matching `public.moderation_logs` columns exactly:
 * { event_type, actor_id, target_user_id, snippet, reason }
 *
 * @param {object} params
 * @param {'ai_block'|'report_created'|'comment_removed'|'live_msg_removed'|'user_strike'|'mod_assigned'|'appeal'} params.eventType
 * @param {string|null} [params.actorId=null]
 * @param {string|null} [params.targetUserId=null]
 * @param {string|null} [params.snippet=null]
 * @param {string|null} [params.reason=null]
 */
export function buildModerationLogPayload({
  eventType,
  actorId = null,
  targetUserId = null,
  snippet = null,
  reason = null,
}) {
  if (!MODERATION_EVENT_TYPES.includes(eventType)) {
    throw new Error(`Invalid moderation_logs.event_type: "${eventType}"`);
  }

  return {
    event_type: eventType,
    actor_id: actorId ?? null,
    target_user_id: targetUserId ?? null,
    snippet: snippet !== null && snippet !== undefined ? buildModerationSnippet(snippet) : null,
    reason: reason ?? null,
  };
}

/**
 * Builds a `moderation_logs` payload for a user appeal (`event_type = 'appeal'`).
 * Matches RLS policy: `actor_id = auth.uid()`.
 *
 * @param {object} params
 * @param {string} params.actorId
 * @param {string} params.originalSnippet
 * @param {string} params.appealReason
 */
export function buildAppealLogPayload({ actorId, originalSnippet, appealReason }) {
  return buildModerationLogPayload({
    eventType: 'appeal',
    actorId,
    targetUserId: actorId,
    snippet: originalSnippet,
    reason: String(appealReason ?? '').trim() || 'User appealed automated moderation block.',
  });
}

/**
 * Evaluates text before sending a comment or live chat message (block-on-send).
 *
 * @param {string} text
 * @param {object} [options]
 * @param {string|null} [options.actorId=null] Authenticated user UUID (`auth.uid()`)
 * @param {string|null} [options.targetUserId=null] Defaults to `actorId` on `ai_block`
 * @param {'en'|'ar'} [options.lang='en'] Preferred feedback language
 * @param {number} [options.maxLength=2000] Max raw character length
 * @returns {{
 *   allowed: boolean,
 *   blocked: boolean,
 *   action: 'allow'|'block',
 *   category: string|null,
 *   reason: string|null,
 *   userMessage: string|null,
 *   userMessageEn: string|null,
 *   userMessageAr: string|null,
 *   matchedTerm: string|null,
 *   normalizedText: string,
 *   moderationLogPayload: object|null
 * }}
 */
export function checkContent(text, options = {}) {
  const {
    actorId = null,
    targetUserId = actorId,
    lang = 'en',
    maxLength = DEFAULT_MAX_CONTENT_LENGTH,
  } = options;

  const rawText = String(text ?? '');
  const trimmed = rawText.trim();
  const normalizedText = normalizeText(trimmed);

  if (!trimmed || !normalizedText) {
    return {
      allowed: false,
      blocked: true,
      action: 'block',
      category: 'empty',
      reason: 'Empty content rejected.',
      userMessage: lang === 'ar' ? USER_MESSAGES.empty.ar : USER_MESSAGES.empty.en,
      userMessageEn: USER_MESSAGES.empty.en,
      userMessageAr: USER_MESSAGES.empty.ar,
      matchedTerm: null,
      normalizedText,
      moderationLogPayload: null,
    };
  }

  if (trimmed.length > maxLength) {
    return {
      allowed: false,
      blocked: true,
      action: 'block',
      category: 'too_long',
      reason: `Content exceeds ${maxLength} characters.`,
      userMessage: lang === 'ar' ? USER_MESSAGES.too_long.ar : USER_MESSAGES.too_long.en,
      userMessageEn: USER_MESSAGES.too_long.en,
      userMessageAr: USER_MESSAGES.too_long.ar,
      matchedTerm: null,
      normalizedText,
      moderationLogPayload: null,
    };
  }

  const spacedCollapsed = collapseSpacedSingleLetters(normalizedText);
  const squeezed = squeezeAllRepeats(spacedCollapsed);

  for (const rule of COMPILED_RULES) {
    for (const entry of rule.entries) {
      const matched =
        containsTerm(normalizedText, entry.norm) ||
        containsTerm(spacedCollapsed, entry.norm) ||
        (entry.squeezed.length >= 4 && containsTerm(squeezed, entry.squeezed));

      if (matched) {
        const msg = USER_MESSAGES[rule.category] ?? USER_MESSAGES.profanity;
        return {
          allowed: false,
          blocked: true,
          action: 'block',
          category: rule.category,
          reason: rule.reason,
          userMessage: lang === 'ar' ? msg.ar : msg.en,
          userMessageEn: msg.en,
          userMessageAr: msg.ar,
          matchedTerm: entry.norm,
          normalizedText,
          moderationLogPayload: buildModerationLogPayload({
            eventType: 'ai_block',
            actorId,
            targetUserId: targetUserId ?? actorId,
            snippet: trimmed,
            reason: `[${rule.category}] ${rule.reason}`,
          }),
        };
      }
    }
  }

  return {
    allowed: true,
    blocked: false,
    action: 'allow',
    category: null,
    reason: null,
    userMessage: null,
    userMessageEn: null,
    userMessageAr: null,
    matchedTerm: null,
    normalizedText,
    moderationLogPayload: null,
  };
}
