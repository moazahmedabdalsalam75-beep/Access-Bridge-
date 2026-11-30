import {
  AIError,
  AIErrorCode,
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  Schema,
  type GenerativeModel,
} from 'firebase/ai';
import { FIREBASE_PROJECT_ID, firebaseAI, isFirebaseAIConfigured } from '../lib/firebase';
import type { Language } from '../i18n/translations';

export type AccessBridgeMode = 'deaf' | 'mute' | 'blind';

export interface HybridContextMessage {
  role: 'partner' | 'user';
  text: string;
}

export interface SmartRepliesResult {
  suggestions: string[];
  inferenceSource: InferenceSource;
  latencyMs: number;
}

export interface ClarifyTextResult {
  clarifiedText: string;
  inferenceSource: InferenceSource;
  latencyMs: number;
}

export type OnDeviceAvailability = 'available' | 'downloadable' | 'unavailable';

export type FirebaseAIErrorCategory = 'config' | 'api' | 'network' | 'unknown';

export interface FormattedFirebaseAIError {
  category: FirebaseAIErrorCategory;
  message: string;
  status?: number;
  code?: string;
}

const CLOUD_MODEL_NAME = 'gemini-2.5-flash';

const smartReplyCloudSchema = Schema.object({
  properties: {
    replies: Schema.array({
      items: Schema.string({
        description: 'Short, natural reply under 6 words for quick tap or speech output.',
      }),
      description: 'Exactly 3 context-aware quick reply suggestions.',
    }),
  },
});

const smartReplyOnDeviceConstraint = {
  type: 'object',
  properties: {
    replies: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['replies'],
};

const clarifyCloudSchema = Schema.object({
  properties: {
    clarifiedText: Schema.string({
      description: 'Short, unambiguous plain-language rewrite preserving exact meaning.',
    }),
  },
});

const clarifyOnDeviceConstraint = {
  type: 'object',
  properties: {
    clarifiedText: { type: 'string' },
  },
  required: ['clarifiedText'],
};

/**
 * Classifies and formats Firebase AI Logic errors into clear, concise bilingual status messages
 * distinguishing configuration, API/permission, and network failures without exposing raw fetch URLs.
 */
export function formatFirebaseAIError(
  error: unknown,
  lang: Language = 'en'
): FormattedFirebaseAIError {
  const isAr = lang === 'ar';
  const projectLabel = FIREBASE_PROJECT_ID || 'Firebase';

  const aiErr = error instanceof AIError ? error : null;
  const code = aiErr?.code;
  const status = aiErr?.customErrorData?.status;
  const details = aiErr?.customErrorData?.errorDetails ?? [];
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const lowerMsg = rawMessage.toLowerCase();

  const detailReasons = details
    .map((d) => (typeof d?.reason === 'string' ? d.reason : ''))
    .filter(Boolean);

  let category: FirebaseAIErrorCategory = 'unknown';
  let message = isAr
    ? 'مشكلة في خدمة الذكاء الاصطناعي: تعذر توليد الرد السحابي. حاول مرة أخرى.'
    : 'AI service issue: Cloud response could not be generated. Please try again.';

  // 1. Configuration errors (missing keys/project ID, invalid key, bad model config)
  if (
    !isFirebaseAIConfigured() ||
    code === AIErrorCode.NO_API_KEY ||
    code === AIErrorCode.NO_APP_ID ||
    code === AIErrorCode.NO_PROJECT_ID ||
    code === AIErrorCode.NO_MODEL ||
    code === AIErrorCode.INVALID_SCHEMA ||
    code === AIErrorCode.ALREADY_INITIALIZED ||
    detailReasons.includes('API_KEY_INVALID') ||
    lowerMsg.includes('api key not valid') ||
    lowerMsg.includes('firebase configuration missing')
  ) {
    category = 'config';
    message = isAr
      ? `مشكلة في الإعدادات: تحقق من إعدادات مشروع Firebase (${projectLabel}) ومفتاح API.`
      : `Configuration issue: Check Firebase setup and API key for project ${projectLabel}.`;
  }
  // 2. Network / connectivity / timeout errors (before HTTP response or offline)
  else if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    (error instanceof DOMException && error.name === 'AbortError') ||
    lowerMsg.includes('timeout has expired') ||
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('network request failed') ||
    lowerMsg.includes('load failed') ||
    (code === AIErrorCode.FETCH_ERROR && status == null)
  ) {
    category = 'network';
    message = isAr
      ? 'مشكلة في الشبكة: تعذر الاتصال بخدمة Firebase AI السحابية. تحقق من اتصالك بالإنترنت.'
      : 'Network issue: Could not reach Firebase AI cloud service. Check your connection.';
  }
  // 3. API / permission / activation / quota / HTTP status errors
  else if (
    code === AIErrorCode.API_NOT_ENABLED ||
    status === 403 ||
    status === 401 ||
    detailReasons.includes('ACCESS_DENIED') ||
    detailReasons.includes('SERVICE_DISABLED') ||
    lowerMsg.includes('permission denied') ||
    lowerMsg.includes('access_denied') ||
    lowerMsg.includes('api_not_enabled')
  ) {
    category = 'api';
    message = isAr
      ? `مشكلة في الـ API (403): فعّل Firebase AI Logic API في لوحة Firebase للمشروع ${projectLabel}.`
      : `API issue (403): Enable Firebase AI Logic API in Firebase Console for ${projectLabel}.`;
  } else if (status === 404 || lowerMsg.includes('not found')) {
    category = 'api';
    message = isAr
      ? `مشكلة في الـ API (404): النموذج أو خدمة Firebase AI Logic غير متاحة للمشروع ${projectLabel}.`
      : `API issue (404): Model or Firebase AI Logic endpoint unavailable for ${projectLabel}.`;
  } else if (status === 429 || lowerMsg.includes('quota') || lowerMsg.includes('resource_exhausted')) {
    category = 'api';
    message = isAr
      ? 'مشكلة في الـ API (429): تم تجاوز حد الطلبات السحابية مؤقتاً. حاول بعد قليل.'
      : 'API issue (429): Cloud rate limit reached. Please retry shortly.';
  } else if (status === 400 || code === AIErrorCode.INVALID_CONTENT || code === AIErrorCode.REQUEST_ERROR) {
    category = 'config';
    message = isAr
      ? 'مشكلة في إعداد الطلب (400): تعذر قبول الطلب من خدمة Firebase AI Logic.'
      : 'Configuration issue (400): Firebase AI Logic rejected the request parameters.';
  } else if ((status != null && status >= 500) || code === AIErrorCode.RESPONSE_ERROR) {
    category = 'api';
    message = isAr
      ? `مشكلة في خدمة الـ API (${status ?? '5xx'}): الخادم السحابي غير متاح مؤقتاً.`
      : `API issue (${status ?? '5xx'}): Firebase AI cloud service is temporarily unavailable.`;
  }

  console.warn('[AccessBridge · Firebase AI Logic]', {
    category,
    code: code ?? 'unknown',
    status: status ?? null,
    reasons: detailReasons,
    projectId: projectLabel,
    rawMessage,
  });

  return { category, message, status, code };
}

/**
 * Safely checks whether Chrome's built-in on-device Prompt API (Gemini Nano) is available.
 * Never throws or blocks UI interactions.
 */
export async function checkOnDeviceAIAvailability(): Promise<OnDeviceAvailability> {
  if (typeof window === 'undefined') return 'unavailable';
  try {
    const win = window as unknown as {
      LanguageModel?: {
        availability?: () => Promise<string>;
      };
      ai?: {
        languageModel?: {
          capabilities?: () => Promise<{ available?: string }>;
        };
      };
    };

    if (win.LanguageModel?.availability) {
      const status = await win.LanguageModel.availability();
      if (status === 'available' || status === 'readily') return 'available';
      if (status === 'downloadable' || status === 'after-download' || status === 'downloading') {
        return 'downloadable';
      }
      return 'unavailable';
    }

    if (win.ai?.languageModel?.capabilities) {
      const caps = await win.ai.languageModel.capabilities();
      if (caps?.available === 'readily') return 'available';
      if (caps?.available === 'after-download') return 'downloadable';
    }
  } catch {
    // Browser does not expose Built-in AI API; Firebase AI Logic handles cloud inference seamlessly.
  }
  return 'unavailable';
}

function getSmartReplyModel(
  lang: Language,
  mode: AccessBridgeMode,
  preferCloud = true
): GenerativeModel {
  const targetLangName = lang === 'ar' ? 'Arabic' : 'English';
  const roleContext =
    mode === 'deaf'
      ? 'a Deaf / Hard of Hearing user replying to a hearing speaker'
      : mode === 'mute'
        ? 'a Non-Verbal user tapping a phrase to be spoken aloud'
        : 'a Blind user replying via brief spoken confirmation';

  const systemPrompt = [
    `You assist ${roleContext} in AccessBridge.`,
    `Generate exactly 3 ultra-short, polite, practical reply suggestions in ${targetLangName}.`,
    'Each reply must be 1 to 5 words maximum so it fits on a single quick-tap button.',
    'Return ONLY valid JSON: {"replies": ["...", "...", "..."]}.',
  ].join(' ');

  return getGenerativeModel(firebaseAI, {
    mode: preferCloud ? InferenceMode.PREFER_IN_CLOUD : InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: {
      model: CLOUD_MODEL_NAME,
      systemInstruction: systemPrompt,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: smartReplyCloudSchema,
        temperature: 0.3,
      },
    },
    onDeviceParams: {
      createOptions: {
        initialPrompts: [
          {
            role: 'system',
            content: [{ type: 'text', value: systemPrompt }],
          },
        ],
      },
      promptOptions: {
        responseConstraint: smartReplyOnDeviceConstraint,
      },
    },
  });
}

function getClarifyModel(
  lang: Language,
  preferCloudForDeepContext: boolean
): GenerativeModel {
  const targetLangName = lang === 'ar' ? 'Arabic' : 'English';
  const systemPrompt = [
    'You clarify live speech-to-text transcripts or long messages for accessibility.',
    `Rewrite the message into crisp, clear, direct ${targetLangName} plain language.`,
    'Fix speech recognition punctuation/run-on phrasing without inventing new facts or changing meaning.',
    'Keep it concise (1 to 2 short sentences).',
    'Return ONLY valid JSON: {"clarifiedText": "..."}.',
  ].join(' ');

  return getGenerativeModel(firebaseAI, {
    mode: preferCloudForDeepContext
      ? InferenceMode.PREFER_IN_CLOUD
      : InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: {
      model: CLOUD_MODEL_NAME,
      systemInstruction: systemPrompt,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: clarifyCloudSchema,
        temperature: 0.2,
      },
    },
    onDeviceParams: {
      createOptions: {
        initialPrompts: [
          {
            role: 'system',
            content: [{ type: 'text', value: systemPrompt }],
          },
        ],
      },
      promptOptions: {
        responseConstraint: clarifyOnDeviceConstraint,
      },
    },
  });
}

function safeParseJson<T>(rawText: string): T | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const CLOUD_SMART_REPLY_TIMEOUT_MS = 4500;

/**
 * Generates contextual on-device smart replies directly in the browser from recent conversation turns
 * whenever Firebase AI Logic cloud inference is unreachable, blocked, or exceeds the latency budget.
 */
export function generateLocalContextualReplies(
  messages: HybridContextMessage[],
  mode: AccessBridgeMode,
  lang: Language
): string[] {
  const isAr = lang === 'ar';
  const latestPartner = [...messages].reverse().find((m) => m.role === 'partner')?.text ?? '';
  const latestAny = messages[messages.length - 1]?.text ?? '';
  const text = (latestPartner || latestAny).trim().toLowerCase();

  if (!text) {
    if (isAr) {
      return mode === 'deaf'
        ? ['مرحباً، تفضل بالكلام', 'تحدث ببطء من فضلك', 'نعم، أنا جاهز']
        : ['مرحباً', 'كيف أساعدك؟', 'أحتاج إلى مساعدة'];
    }
    return mode === 'deaf'
      ? ['Hello, please go ahead', 'Please speak clearly', 'Yes, I am ready']
      : ['Hello', 'How can I help?', 'I need help'];
  }

  // Greetings
  if (
    /\b(hi|hello|hey|morning|afternoon|evening|welcome)\b/.test(text) ||
    /(مرحبا|مرحباً|أهلا|اهلا|السلام|صباح|مساء|كيف حال|ازيك|أهلاً)/.test(text)
  ) {
    return isAr
      ? ['مرحباً بك!', 'أنا بخير، شكراً', 'كيف أساعدك؟']
      : ['Hello! Nice to meet you', "I'm doing well, thanks", 'How can we help?'];
  }

  // Gratitude
  if (
    /\b(thank|thanks|appreciate|grateful)\b/.test(text) ||
    /(شكر|شكراً|متشكر|تسلم|يعطيك العافية)/.test(text)
  ) {
    return isAr
      ? ['عفواً، على الرحب', 'يسعدني المساعدة', 'بكل سرور']
      : ["You're welcome", 'Happy to help', 'Anytime!'];
  }

  // Emergency / medical / urgent help
  if (
    /\b(help|assist|emergency|urgent|pain|hurt|doctor|hospital|sick)\b/.test(text) ||
    /(مساعد|ساعد|طوارئ|إسعاف|مستشفى|طبيب|ألم|تعبان|مريض)/.test(text)
  ) {
    return isAr
      ? ['نعم، أحتاج مساعدة', 'انتظر لحظة من فضلك', 'اتصل بالمساعدة']
      : ['Yes, please help me', 'One moment please', 'Call assistance please'];
  }

  // Directions / locations
  if (
    /\b(where|exit|bathroom|restroom|toilet|floor|door|way|find|room|office)\b/.test(text) ||
    /(أين|فين|وين|مخرج|حمام|دورة|طابق|دور|باب|طريق|مكان|غرفة|مكتب)/.test(text)
  ) {
    return isAr
      ? ['أشر لي للطريق', 'اكتب المكان هنا', 'شكراً، فهمت']
      : ['Please point the way', 'Can you write it?', 'Got it, thank you'];
  }

  // Clarity / repeat / speed
  if (
    /\b(understand|repeat|again|clear|slow|slower|mean|hear|read)\b/.test(text) ||
    /(تفهم|فاهم|فهمت|أعد|كرر|تاني|واضح|ببطء|بطء|تسمع|تقرأ)/.test(text)
  ) {
    if (isAr) {
      return mode === 'deaf'
        ? ['نعم، أنا أفهم', 'تحدث ببطء من فضلك', 'اكتبها لي هنا']
        : ['نعم، أنا أفهم', 'أعد الكلام من فضلك', 'لحظة واحدة'];
    }
    return mode === 'deaf'
      ? ['Yes, I understand', 'Please speak slower', 'Can you type it?']
      : ['Yes, I understand', 'Please repeat that', 'One moment please'];
  }

  // Water / food / drinks
  if (
    /\b(water|drink|food|eat|coffee|tea|hungry|thirsty)\b/.test(text) ||
    /(ماء|مياه|اشرب|شرب|أكل|طعام|قهوة|شاي|عطشان|جوعان)/.test(text)
  ) {
    return isAr
      ? ['نعم، من فضلك', 'ماء فقط من فضلك', 'لا، شكراً لك']
      : ['Yes, please', 'Just water please', 'No, thank you'];
  }

  // Time / waiting / readiness
  if (
    /\b(wait|minute|second|ready|time|when|soon|now|later)\b/.test(text) ||
    /(انتظر|دقيقة|ثانية|جاهز|وقت|متى|قريبا|الآن|لاحقا)/.test(text)
  ) {
    return isAr
      ? ['لحظة واحدة من فضلك', 'نعم، أنا جاهز', 'خذ وقتك']
      : ['One moment please', 'Yes, I am ready', 'Take your time'];
  }

  // Contact / name / family
  if (
    /\b(name|who|call|phone|number|family|contact)\b/.test(text) ||
    /(اسمك|مين|من أنت|اتصل|تليفون|هاتف|رقم|عائلتي|عائلة)/.test(text)
  ) {
    return isAr
      ? ['سأكتب لك الآن', 'اتصل بعائلتي من فضلك', 'لحظة من فضلك']
      : ['Let me type it', 'Please call my family', 'One moment please'];
  }

  // General questions
  if (
    text.includes('?') ||
    text.includes('؟') ||
    /^(can|could|would|do|did|does|are|is|will|should|have)\b/.test(text) ||
    /^(هل|ممكن|تريد|تحب|تحتاج|عايز)/.test(text)
  ) {
    return isAr
      ? ['نعم، من فضلك', 'لا، شكراً', 'أمهلني لحظة']
      : ['Yes, please', 'No, thank you', 'One moment please'];
  }

  // Default contextual acknowledgement
  if (isAr) {
    return mode === 'deaf'
      ? ['فهمت، شكراً لك', 'هل يمكنك التوضيح؟', 'تفضل، أتابعك']
      : ['شكراً لك', 'نعم، أفهم', 'لحظة من فضلك'];
  }
  return mode === 'deaf'
    ? ['Got it, thank you', 'Could you clarify?', 'Please keep going']
    : ['Thank you', 'I understand', 'One moment please'];
}

/**
 * Generates up to 3 contextual smart replies using Firebase AI Logic cloud inference first
 * (`InferenceMode.PREFER_IN_CLOUD` for `accessbridge-1`) with a fast timeout and seamless
 * on-device contextual fallback if the cloud call fails or is slow.
 */
export async function generateHybridSmartReplies(params: {
  messages: HybridContextMessage[];
  mode: AccessBridgeMode;
  lang: Language;
  preferCloud?: boolean;
}): Promise<SmartRepliesResult> {
  const { messages, mode, lang, preferCloud = true } = params;
  const start = performance.now();

  if (!isFirebaseAIConfigured()) {
    return {
      suggestions: generateLocalContextualReplies(messages, mode, lang),
      inferenceSource: InferenceSource.ON_DEVICE,
      latencyMs: Math.round(performance.now() - start),
    };
  }

  const recentTurns = messages
    .slice(-5)
    .map((m) => `${m.role === 'partner' ? 'Partner' : 'User'}: ${m.text}`)
    .join('\n');

  const prompt =
    recentTurns.length > 0
      ? `Recent conversation:\n${recentTurns}\n\nSuggest 3 short contextual replies for User:`
      : `Suggest 3 short polite opening replies in ${lang === 'ar' ? 'Arabic' : 'English'}.`;

  const controller = new AbortController();
  let timeoutId: number | undefined;

  try {
    const model = getSmartReplyModel(lang, mode, preferCloud);
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(() => {
        controller.abort();
        reject(new DOMException('Cloud smart reply request timed out', 'AbortError'));
      }, CLOUD_SMART_REPLY_TIMEOUT_MS);
    });

    const result = await Promise.race([
      model.generateContent(prompt, {
        timeout: CLOUD_SMART_REPLY_TIMEOUT_MS,
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);

    const raw = result.response.text();
    const parsed = safeParseJson<{ replies?: unknown }>(raw);

    const cloudSuggestions = Array.isArray(parsed?.replies)
      ? parsed.replies
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((s) => s.trim())
          .slice(0, 3)
      : [];

    if (cloudSuggestions.length > 0) {
      return {
        suggestions: cloudSuggestions,
        inferenceSource: result.response.inferenceSource ?? InferenceSource.IN_CLOUD,
        latencyMs: Math.round(performance.now() - start),
      };
    }

    return {
      suggestions: generateLocalContextualReplies(messages, mode, lang),
      inferenceSource: InferenceSource.ON_DEVICE,
      latencyMs: Math.round(performance.now() - start),
    };
  } catch (err) {
    const info = formatFirebaseAIError(err, lang);
    console.info('[AccessBridge · Smart Replies Fallback]', {
      fallback: 'on-device-contextual',
      category: info.category,
      status: info.status ?? null,
      projectId: FIREBASE_PROJECT_ID,
    });
    return {
      suggestions: generateLocalContextualReplies(messages, mode, lang),
      inferenceSource: InferenceSource.ON_DEVICE,
      latencyMs: Math.round(performance.now() - start),
    };
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

/**
 * Clarifies or simplifies speech transcripts/messages using Firebase AI Logic hybrid inference.
 * Longer/multi-clause text prefers cloud inference for deeper context while maintaining offline/on-device fallback.
 */
export async function clarifyTextWithHybridAI(params: {
  text: string;
  lang: Language;
  deepContext?: boolean;
}): Promise<ClarifyTextResult> {
  const { text, lang, deepContext } = params;
  if (!isFirebaseAIConfigured()) {
    throw new AIError(AIErrorCode.NO_PROJECT_ID, 'Firebase configuration missing.');
  }

  const cleaned = text.trim();
  const start = performance.now();

  const preferCloud = deepContext ?? cleaned.length > 90;
  const model = getClarifyModel(lang, preferCloud);

  const result = await model.generateContent(`Clarify this message:\n"${cleaned}"`);
  const raw = result.response.text();
  const parsed = safeParseJson<{ clarifiedText?: unknown }>(raw);

  const clarifiedText =
    typeof parsed?.clarifiedText === 'string' && parsed.clarifiedText.trim().length > 0
      ? parsed.clarifiedText.trim()
      : raw.trim();

  return {
    clarifiedText,
    inferenceSource: result.response.inferenceSource ?? InferenceSource.IN_CLOUD,
    latencyMs: Math.round(performance.now() - start),
  };
}

export { InferenceSource };
