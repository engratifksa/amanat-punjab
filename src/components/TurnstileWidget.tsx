import { useEffect, useRef } from 'react';
import { ShieldCheck } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  siteKey?: string | null;
  onToken: (token: string | null) => void;
}

const SCRIPT_ID = 'cf-turnstile-script';

export function TurnstileWidget({ siteKey, onToken }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const cleanKey = (siteKey || '').trim();

  useEffect(() => {
    if (!cleanKey) return;

    const mountWidget = () => {
      if (!containerRef.current || !window.turnstile) return;
      containerRef.current.innerHTML = '';
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: cleanKey,
        theme: 'light',
        callback: (token) => onToken(token),
        'expired-callback': () => onToken(null),
        'error-callback': () => onToken(null),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = SCRIPT_ID;
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', mountWidget);
      return () => {
        script?.removeEventListener('load', mountWidget);
      };
    }

    return () => {
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup
        }
      }
    };
  }, [cleanKey, onToken]);

  if (!cleanKey) return null;

  return (
    <div className="rounded-xl border border-emerald-900/15 bg-emerald-50/40 p-3 space-y-2">
      <p className="text-[11px] font-bold text-emerald-950 flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
        <span>Amanat Bot Shield (Cloudflare Turnstile)</span>
      </p>
      <div ref={containerRef} />
    </div>
  );
}
