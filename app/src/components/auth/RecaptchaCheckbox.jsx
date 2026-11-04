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

/** Track the auth page theme so the widget can switch between Google's light and dark skins. */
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

/**
 * Render the "I'm not a robot" checkbox after the form's credential fields are complete.
 * Reports whether a token is required so forms can gate submission.
 */
export default function RecaptchaCheckbox({ onToken, onRequiredChange, resetSignal = 0, visible = true }) {
  const [siteKey, setSiteKey] = useState('');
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
  }, []);

  useEffect(() => {
    if (!visible) {
      tokenHandler.current?.('');
      return undefined;
    }
    if (!siteKey || !container.current) return undefined;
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
      widget.current = grecaptcha.render(node, {
        sitekey: siteKey,
        theme: isDark ? 'dark' : 'light',
        callback: token => tokenHandler.current?.(token),
        'expired-callback': () => tokenHandler.current?.(''),
        'error-callback': () => tokenHandler.current?.(''),
      });
    }).catch(() => {
      if (!active) return;
      setError('Could not load reCAPTCHA. Check your connection and refresh.');
      requiredHandler.current?.(true);
    });
    return () => {
      active = false;
      clearWidget();
    };
  }, [siteKey, isDark, visible]);

  useEffect(() => {
    if (!resetSignal || widget.current == null) return;
    try { window.grecaptcha?.reset(widget.current); } catch { /* Widget was already removed. */ }
    tokenHandler.current?.('');
  }, [resetSignal]);

  if (!visible) return null;
  if (!siteKey) return error ? <p role="alert" className="auth-error">{error}</p> : null;
  return (
    <div className="auth-recaptcha">
      <div ref={container} />
      {error && <p role="alert" className="auth-error">{error}</p>}
    </div>
  );
}
