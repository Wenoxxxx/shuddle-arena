import { useEffect, useRef, useState } from 'react';
import { authApi } from '../../lib/api';

let loader;

/** Load the explicit-render v2 script once and reuse it across auth pages. */
function loadRecaptcha() {
  if (window.grecaptcha?.render) return Promise.resolve(window.grecaptcha);
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const callbackName = '__shuddleRecaptchaLoaded';
      window[callbackName] = () => resolve(window.grecaptcha);
      const script = document.createElement('script');
      script.src = `https://www.google.com/recaptcha/api.js?onload=${callbackName}&render=explicit`;
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        delete window[callbackName];
        loader = undefined;
        reject(new Error('reCAPTCHA failed to load'));
      };
      document.head.appendChild(script);
    });
  }
  return loader;
}

function useIsDarkTheme() {
  const [isDark, setIsDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

/** Render Google's standard v2 "I'm not a robot" checkbox; pass siteKey to test a specific key instead of the live one. */
export default function RecaptchaCheckbox({ onToken, onRequiredChange, resetSignal = 0, visible = true, siteKey: fixedSiteKey }) {
  const [liveSiteKey, setSiteKey] = useState('');
  const fixed = fixedSiteKey !== undefined;
  const siteKey = fixed ? fixedSiteKey : liveSiteKey;
  const [error, setError] = useState('');
  const isDark = useIsDarkTheme();
  const container = useRef(null);
  const widget = useRef(null);
  const tokenHandler = useRef(onToken);
  const requiredHandler = useRef(onRequiredChange);

  useEffect(() => {
    tokenHandler.current = onToken;
    requiredHandler.current = onRequiredChange;
  });

  useEffect(() => {
    if (fixed) return undefined;
    let active = true;
    authApi.recaptcha().then(({ data }) => {
      if (!active) return;
      const key = data?.enabled && data?.siteKey ? data.siteKey : '';
      setSiteKey(key);
      requiredHandler.current?.(Boolean(key));
      if (!key) tokenHandler.current?.('');
    }).catch(() => {
      if (!active) return;
      requiredHandler.current?.(false);
      tokenHandler.current?.('');
    });
    return () => { active = false; };
  }, [fixed]);

  useEffect(() => {
    if (!visible || !siteKey || !container.current) {
      tokenHandler.current?.('');
      return undefined;
    }
    const node = container.current;
    let active = true;
    const clearWidget = () => {
      widget.current = null;
      node.replaceChildren();
      tokenHandler.current?.('');
    };

    setError('');
    loadRecaptcha().then(grecaptcha => {
      if (!active) return;
      node.replaceChildren();
      try {
        // Google refuses to render twice in one element, even after it is emptied.
        widget.current = grecaptcha.render(node.appendChild(document.createElement('div')), {
          sitekey: siteKey,
          theme: isDark ? 'dark' : 'light',
          callback: token => tokenHandler.current?.(token),
          'expired-callback': () => tokenHandler.current?.(''),
          'error-callback': () => {
            tokenHandler.current?.('');
            setError('reCAPTCHA verification failed. Please try again.');
          },
        });
      } catch {
        setError('Could not start reCAPTCHA. Configure a v2 checkbox site key.');
      }
    }).catch(() => {
      if (!active) return;
      setError('Could not load reCAPTCHA. Check your connection and refresh.');
      requiredHandler.current?.(true);
    });

    return () => {
      active = false;
      clearWidget();
    };
  }, [siteKey, isDark, visible, resetSignal]);

  if (!visible) return null;
  if (!siteKey) return error ? <p role="alert" className="auth-error">{error}</p> : null;
  return (
    // Outer slot grows from 0 height so only the controls below it slide down.
    <div className="auth-recaptcha-slot">
      <div>
        <div className="auth-recaptcha">
          <div ref={container} />
          {error && <p role="alert" className="auth-error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
