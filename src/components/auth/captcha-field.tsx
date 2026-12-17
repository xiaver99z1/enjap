import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CaptchaChallengePayload,
  createCaptchaChallengeFn,
} from "@/server/functions/captcha";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

export interface CaptchaSubmissionValue {
  mode: "turnstile" | "svg";
  challengeId: string;
  answer: string;
  turnstileToken: string;
}

export function buildCaptchaRequestHeaders(
  value: CaptchaSubmissionValue | null,
): Record<string, string> {
  if (!value) {
    return {};
  }
  if (value.mode === "turnstile") {
    return value.turnstileToken
      ? { "x-captcha-response": value.turnstileToken }
      : {};
  }
  if (value.challengeId && value.answer.trim()) {
    return {
      "x-captcha-id": value.challengeId,
      "x-captcha-answer": value.answer.trim(),
    };
  }
  return {};
}

export function CaptchaField({
  refreshSignal,
  onChange,
}: {
  refreshSignal: number;
  onChange: (value: CaptchaSubmissionValue) => void;
}) {
  const [challenge, setChallenge] = useState<CaptchaChallengePayload | null>(
    null,
  );
  const [answer, setAnswer] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const loadChallenge = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setAnswer("");
    setTurnstileToken("");
    try {
      const next = await createCaptchaChallengeFn();
      setChallenge(next);
      onChangeRef.current({
        mode: next.mode,
        challengeId: next.mode === "svg" ? next.challengeId : "",
        answer: "",
        turnstileToken: "",
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load CAPTCHA.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenge();
  }, [loadChallenge, refreshSignal]);

  useEffect(() => {
    if (!challenge || challenge.mode !== "turnstile") {
      return;
    }

    const siteKey = challenge.siteKey;
    const container = turnstileContainerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;

    function mountTurnstile() {
      if (cancelled || !window.turnstile || !container) {
        return;
      }
      if (turnstileWidgetIdRef.current) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
      turnstileWidgetIdRef.current = window.turnstile.render(container, {
        sitekey: siteKey,
        callback: (token) => {
          setTurnstileToken(token);
          onChangeRef.current({
            mode: "turnstile",
            challengeId: "",
            answer: "",
            turnstileToken: token,
          });
        },
        "expired-callback": () => {
          setTurnstileToken("");
          onChangeRef.current({
            mode: "turnstile",
            challengeId: "",
            answer: "",
            turnstileToken: "",
          });
        },
      });
    }

    if (window.turnstile) {
      mountTurnstile();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
      );
      if (existingScript) {
        existingScript.addEventListener("load", mountTurnstile, { once: true });
      } else {
        const script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.addEventListener("load", mountTurnstile, { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [challenge]);

  if (loadError) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 space-y-2">
        <p>{loadError}</p>
        <button
          type="button"
          onClick={() => void loadChallenge()}
          className="font-semibold text-[#028187] hover:underline"
        >
          Retry CAPTCHA
        </button>
      </div>
    );
  }

  if (loading || !challenge) {
    return (
      <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
    );
  }

  if (challenge.mode === "turnstile") {
    return (
      <div className="space-y-1">
        <p className="text-xs font-semibold text-slate-700">
          Security Verification
        </p>
        <div ref={turnstileContainerRef} />
        <input type="hidden" value={turnstileToken} readOnly />
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="enjap-captcha-answer"
          className="text-xs font-semibold text-slate-700"
        >
          Security CAPTCHA
        </label>
        <button
          type="button"
          onClick={() => void loadChallenge()}
          className="text-[11px] font-semibold text-[#028187] hover:underline"
        >
          New code
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <img
          src={challenge.imageDataUrl}
          alt="CAPTCHA verification characters"
          className="h-14 w-[180px] shrink-0 rounded-lg border border-slate-200 bg-white select-none"
        />
        <input
          id="enjap-captcha-answer"
          type="text"
          required
          autoComplete="off"
          value={answer}
          onChange={(e) => {
            const nextVal = e.target.value.toUpperCase();
            setAnswer(nextVal);
            onChange({
              mode: "svg",
              challengeId: challenge.challengeId,
              answer: nextVal,
              turnstileToken: "",
            });
          }}
          placeholder="Type code"
          className="min-w-[110px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold tracking-widest uppercase focus:border-[#028187] focus:outline-none"
        />
      </div>
    </div>
  );
}
