/* eslint-disable react-refresh/only-export-components */
import { useLocation, useSearchParams } from 'react-router-dom';
import { inPageStepState } from '../../hooks/use-url-step';

/** Read and write one sub-tab value in the URL (e.g. ?tab=paid). */
export function useTabParam(param = 'tab', fallback) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const value = params.get(param) ?? fallback;
  // setValue(next, { push: true }) makes the change a history entry, so Back returns to the previous tab
  // instead of leaving the page. By default the current entry is replaced.
  const setValue = (next, { push = false } = {}) => {
    if (push && next === value) return;
    setParams((prev) => {
      const copy = new URLSearchParams(prev);
      copy.set(param, next);
      return copy;
    }, { replace: !push, state: push ? inPageStepState(location.state) : location.state });
  };
  return [value, setValue];
}

/** Sub-tab bar. Scrolls inside its own container so the page never widens. */
export default function SubTabs({ tabs = [], value, onChange, label = 'Sections' }) {
  return (
    <div className="w-full min-w-0 overflow-x-auto border-b border-border [scrollbar-width:none]" role="tablist" aria-label={label}>
      <div className="flex w-max min-w-full items-stretch gap-1">
        {tabs.map((tab) => {
          const active = tab.value === value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.value)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
                active
                  ? 'border-brand-accent text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
              {tab.count != null && (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  active ? 'bg-brand-accent/15 text-brand-accent' : 'bg-muted text-muted-foreground'
                }`}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
