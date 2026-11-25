import { useEffect, useRef, useState } from 'react';
import './floating-scrollbar.css';

const MIN_SCROLLABLE_OVERFLOW = 4;

export default function FloatingScrollbar({ scrollRef, thumbScale = 1 }) {
  const railRef = useRef(null);
  const [thumb, setThumb] = useState({ height: 0, top: 0, progress: 0 });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = scrollRef?.current ?? window;
    const root = target === window ? document.documentElement : target;
    const query = window.matchMedia('(min-width: 768px) and (pointer: fine)');
    let frame;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!railRef.current) return;
        const viewport = target === window ? window.innerHeight : root.clientHeight;
        const maximum = Math.max(0, root.scrollHeight - viewport);
        const railHeight = railRef.current.clientHeight;
        const height = maximum ? Math.max(24, Math.min(railHeight, railHeight * viewport / root.scrollHeight) * thumbScale) : 0;
        const progress = maximum ? Math.min(1, Math.max(0, (target === window ? window.scrollY : root.scrollTop) / maximum)) : 0;
        // A few pixels of overflow (sub-pixel rounding, a trailing margin) is not a scrollable page; keep the bar hidden.
        setVisible(query.matches && maximum > MIN_SCROLLABLE_OVERFLOW);
        setThumb({ height, top: progress * (railHeight - height), progress });
      });
    };
    const observer = new ResizeObserver(update);
    // A pane keeps its own size when its content changes, so its children are observed too, including ones a route swaps in.
    const content = target === window ? document.body : root;
    const observeContent = () => {
      observer.disconnect();
      observer.observe(root);
      if (target === window) observer.observe(document.body);
      else for (const child of root.children) observer.observe(child);
      update();
    };
    const mutations = new MutationObserver(observeContent);
    mutations.observe(content, { childList: true });
    // Entrance animations move content past its resting place without resizing it.
    content.addEventListener('animationend', update);
    content.addEventListener('transitionend', update);
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    query.addEventListener('change', update);
    observeContent();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutations.disconnect();
      content.removeEventListener('animationend', update);
      content.removeEventListener('transitionend', update);
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      query.removeEventListener('change', update);
    };
  }, [scrollRef, thumbScale]);

  function scrollAt(clientY, offset = thumb.height / 2) {
    const target = scrollRef?.current ?? window;
    const root = target === window ? document.documentElement : target;
    const rail = railRef.current;
    if (!rail) return;
    const available = rail.clientHeight - thumb.height;
    const maximum = root.scrollHeight - (target === window ? window.innerHeight : root.clientHeight);
    if (available <= 0 || maximum <= 0) return;
    const fraction = Math.min(1, Math.max(0, (clientY - rail.getBoundingClientRect().top - offset) / available));
    if (target === window) window.scrollTo(0, fraction * maximum);
    else target.scrollTo({ top: fraction * maximum, behavior: 'instant' });
  }

  function startDrag(event) {
    event.preventDefault();
    const element = event.currentTarget;
    const offset = event.clientY - element.getBoundingClientRect().top;
    element.setPointerCapture(event.pointerId);
    const move = next => scrollAt(next.clientY, offset);
    const stop = () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', stop);
      element.removeEventListener('pointercancel', stop);
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', stop, { once: true });
    element.addEventListener('pointercancel', stop, { once: true });
  }

  return <div className={`floating-scrollbar ${scrollRef ? 'floating-scrollbar--panel' : ''} ${visible ? 'is-visible' : ''}`}
    role="scrollbar" aria-label="Page scrollbar" aria-orientation="vertical"
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(thumb.progress * 100)} tabIndex={visible ? 0 : -1}
    onKeyDown={event => {
      const delta = { ArrowDown: 80, ArrowUp: -80, PageDown: 400, PageUp: -400 }[event.key];
      if (delta === undefined) return;
      event.preventDefault();
      (scrollRef?.current ?? window).scrollBy({ top: delta, behavior: 'smooth' });
    }}>
    <div ref={railRef} className="floating-scrollbar__rail" onPointerDown={event => {
      if (event.target === event.currentTarget) scrollAt(event.clientY);
    }}>
      <div className="floating-scrollbar__thumb" style={{ height: thumb.height, top: thumb.top }} onPointerDown={startDrag} />
    </div>
  </div>;
}
