import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../i18n/translations';
import {
  clarifyTextWithHybridAI,
  formatFirebaseAIError,
  generateHybridSmartReplies,
  InferenceSource,
  type AccessBridgeMode,
  type HybridContextMessage,
} from '../services/firebaseAiLogic';

export interface ClarifiedEntry {
  text: string;
  source: InferenceSource;
}

export interface SmartReplyRequestOptions {
  preferCloud?: boolean;
}

export function useHybridAI(mode: AccessBridgeMode, lang: Language) {
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [repliesSource, setRepliesSource] = useState<InferenceSource | null>(null);
  const [isLoadingReplies, setIsLoadingReplies] = useState(false);

  const [clarifiedMap, setClarifiedMap] = useState<Record<string, ClarifiedEntry>>({});
  const [clarifyingId, setClarifyingId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const repliesReqIdRef = useRef(0);
  const clarifyReqIdRef = useRef(0);

  // Clear stale language-specific smart replies when switching language
  useEffect(() => {
    setSmartReplies([]);
    setRepliesSource(null);
    setAiError(null);
  }, [lang, mode]);

  const requestSmartReplies = useCallback(
    async (messages: HybridContextMessage[], options?: SmartReplyRequestOptions) => {
      const reqId = ++repliesReqIdRef.current;
      setIsLoadingReplies(true);
      setAiError(null);
      try {
        const res = await generateHybridSmartReplies({
          messages,
          mode,
          lang,
          preferCloud: options?.preferCloud ?? true,
        });
        if (repliesReqIdRef.current !== reqId) return;
        setSmartReplies(res.suggestions);
        setRepliesSource(res.inferenceSource);
      } catch {
        if (repliesReqIdRef.current !== reqId) return;
        // Seamless on-device fallback guarantees Smart Replies never fails visibly
        setAiError(null);
      } finally {
        if (repliesReqIdRef.current === reqId) {
          setIsLoadingReplies(false);
        }
      }
    },
    [lang, mode]
  );

  const clarifyMessage = useCallback(
    async (
      messageId: string,
      text: string,
      onClarified?: (clarifiedText: string, source: InferenceSource) => void
    ) => {
      const existing = clarifiedMap[messageId];
      if (existing) {
        onClarified?.(existing.text, existing.source);
        return;
      }

      const reqId = ++clarifyReqIdRef.current;
      setClarifyingId(messageId);
      setAiError(null);
      try {
        const res = await clarifyTextWithHybridAI({ text, lang });
        if (clarifyReqIdRef.current !== reqId) return;
        setClarifiedMap((prev) => ({
          ...prev,
          [messageId]: { text: res.clarifiedText, source: res.inferenceSource },
        }));
        onClarified?.(res.clarifiedText, res.inferenceSource);
      } catch (err) {
        if (clarifyReqIdRef.current !== reqId) return;
        setAiError(formatFirebaseAIError(err, lang).message);
      } finally {
        if (clarifyReqIdRef.current === reqId) {
          setClarifyingId(null);
        }
      }
    },
    [clarifiedMap, lang]
  );

  const clearAiError = useCallback(() => setAiError(null), []);

  return {
    smartReplies,
    repliesSource,
    isLoadingReplies,
    clarifiedMap,
    clarifyingId,
    aiError,
    requestSmartReplies,
    clarifyMessage,
    clearAiError,
  };
}
