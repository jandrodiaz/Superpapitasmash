import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const pillStyle: React.CSSProperties = {
  background: 'rgba(26, 41, 87, 0.9)',
  color: '#ffffff',
  border: '2px solid #66f2a3',
  borderRadius: 14,
  padding: '8px 14px',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
  fontFamily: 'system-ui, -apple-system, sans-serif',
  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
};

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button type="button" onClick={handleInstall} style={pillStyle}>
        Instalar app
      </button>

      {showGuide && (
        <div
          onClick={() => setShowGuide(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 12, 32, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(420px, 92vw)',
              background: '#132152',
              border: '3px solid #ffd940',
              borderRadius: 20,
              padding: 20,
              color: '#fff',
              fontFamily: 'system-ui, -apple-system, sans-serif',
              boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
            }}
          >
            <div style={{ fontSize: 19, fontWeight: 900, color: '#ffe040', marginBottom: 10 }}>
              Instalar Super Papita Smash
            </div>
            {isIOS ? (
              <div style={{ fontSize: 14, lineHeight: 1.5, color: '#e6f0ff' }}>
                1. Pulsa el botón <strong>Compartir</strong> en Safari.<br />
                2. Baja y elige <strong>Añadir a pantalla de inicio</strong>.
              </div>
            ) : (
              <div style={{ fontSize: 14, lineHeight: 1.5, color: '#e6f0ff' }}>
                En <strong>Android (Chrome)</strong>: pulsa el menú <strong>⋮</strong> y elige{' '}
                <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.
                <br />
                <br />
                Para generar un <strong>.apk</strong> real: publica la web y pásala por{' '}
                <strong>pwabuilder.com</strong> (o empaquétala con Capacitor en tu PC).
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              style={{ ...pillStyle, width: '100%', marginTop: 14, borderColor: '#ffd940', textAlign: 'center' }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
