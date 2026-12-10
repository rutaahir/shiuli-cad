import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'shiuli_pwa_install_dismissed';

export const PWAInstallPrompt: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [manualHelp, setManualHelp] = useState(false);

  useEffect(() => {
    // Do not show if user clicked "Do not show me again" or if already running as installed app
    if (typeof window === 'undefined') return;
    if (localStorage.getItem(DISMISS_KEY) === 'true') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowPrompt(true);
    };

    const handleAppInstalled = () => {
      setShowPrompt(false);
      setDeferredPrompt(null);
      localStorage.setItem(DISMISS_KEY, 'true');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Show welcome prompt shortly after entering site if not dismissed
    const timer = window.setTimeout(() => {
      if (localStorage.getItem(DISMISS_KEY) !== 'true') {
        setShowPrompt(true);
      }
    }, 2500);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          localStorage.setItem(DISMISS_KEY, 'true');
          setShowPrompt(false);
        }
        setDeferredPrompt(null);
      } catch {
        setManualHelp(true);
      }
    } else {
      setManualHelp(true);
    }
  };

  const handleNeverShowAgain = () => {
    localStorage.setItem(DISMISS_KEY, 'true');
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 z-50 mx-auto max-w-[380px] sm:w-[348px] animate-fadeIn">
      <div className="relative overflow-hidden bg-[#0B1330]/95 backdrop-blur-md border border-[#D4AF37]/55 rounded-2xl p-3.5 sm:p-4 shadow-[0_16px_40px_rgba(7,13,34,0.45)] text-[#FAF8F3] space-y-3">
        {/* Top subtle gold accent line */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#D4AF37]/80 to-transparent" />

        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white p-1.5 shrink-0 border border-[#D4AF37]/40 shadow-sm flex items-center justify-center overflow-hidden">
              <img
                src="/assets/favicon.png"
                alt="Shiuli CAD"
                width={44}
                height={44}
                style={{ width: '100%', height: '100%' }}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-serif text-[14px] sm:text-[15px] font-bold text-[#F5E7A3] leading-tight truncate">
                Install Shiuli CAD App
              </h4>
              <p className="text-[11px] sm:text-xs text-slate-300 leading-snug mt-0.5">
                Get instant 1-tap access from your home screen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPrompt(false)}
            className="p-1.5 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
            aria-label="Close install prompt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {manualHelp && (
          <p className="text-[11px] leading-relaxed text-[#F5E7A3] bg-white/10 rounded-xl px-3 py-2 border border-[#D4AF37]/30">
            In your browser menu (⋮ or Share), tap <strong>Add to Home screen</strong> or <strong>Install App</strong>.
          </p>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex-1 h-9 px-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-[11px] sm:text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm cursor-pointer hover:brightness-105 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Install App</span>
          </button>
          <button
            type="button"
            onClick={handleNeverShowAgain}
            className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 text-[11px] sm:text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            Don&apos;t show again
          </button>
        </div>
      </div>
    </div>
  );
};
