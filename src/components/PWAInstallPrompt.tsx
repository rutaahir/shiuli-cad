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
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96 z-50 animate-fadeIn">
      <div className="bg-[#0B1330] border-2 border-[#D4AF37]/70 rounded-2xl p-4 shadow-2xl text-[#FAF8F3] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-xl p-1.5 shrink-0 border border-[#D4AF37]/40">
              <img src="/assets/logo.png" alt="Shiuli CAD" className="h-8 w-auto object-contain" />
            </div>
            <div>
              <h4 className="font-serif text-sm font-bold text-[#F5E7A3]">
                Install Shiuli CAD App
              </h4>
              <p className="text-[11px] text-slate-300 leading-snug">
                Add Shiuli CAD Studio to your home screen for instant 1-tap access.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPrompt(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Close install prompt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {manualHelp && (
          <p className="text-[11px] text-[#F5E7A3] bg-white/10 rounded-xl px-3 py-2 border border-[#D4AF37]/30">
            In your browser menu (⋮ or Share), tap <strong>Add to Home screen</strong> or <strong>Install App</strong>.
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#070D22] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow cursor-pointer hover:brightness-105 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Yes, Install</span>
          </button>
          <button
            type="button"
            onClick={handleNeverShowAgain}
            className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-medium cursor-pointer transition-colors"
          >
            Do not show me again
          </button>
        </div>
      </div>
    </div>
  );
};
