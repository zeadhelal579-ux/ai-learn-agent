import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { errorText, type Question } from './api';

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    logo: <><rect x="3" y="3" width="18" height="18" rx="5"/><path d="m12 6 1.5 4.5L18 12l-4.5 1.5L12 18l-1.5-4.5L6 12l4.5-1.5z"/></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/></>,
    book: <><path d="M3 5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M13 5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/></>,
    spark: <><path d="M12 2 9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5z"/></>,
    people: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 4 4v2"/></>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/></>,
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.book}</svg>;
}

export function Message({ children, positive = false }: { children: ReactNode; positive?: boolean }) {
  if (!children) return null;
  return <div className={`notice ${positive ? 'good' : ''}`} role={positive ? 'status' : 'alert'}>{children}</div>;
}

export function Loading({ text = 'جاري التحميل…' }: { text?: string }) {
  return <div className="panel loading" role="status"><span className="loader" />{text}</div>;
}

export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: unknown }>({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({});
    load(controller.signal).then(
      data => { if (!controller.signal.aborted) setState({ data }); },
      error => { if (!controller.signal.aborted) setState({ error }); },
    );
    return () => controller.abort();
  }, [key, retry]);
  return { ...state, reload: () => setRetry(value => value + 1) };
}

export function LoadError({ error, reload }: { error: unknown; reload: () => void }) {
  return <div className="panel block-stack"><Message>{errorText(error)}</Message><button className="secondary" onClick={reload}>إعادة المحاولة</button></div>;
}

export function Questions({ items, answers, onChange }: {
  items: Question[]; answers: Record<string, number>; onChange: (id: string, number: number) => void;
}) {
  return <div className="question-list">{items.map(item =>
    <fieldset className="question" key={item.id}>
      <legend dir="auto">{item.text}</legend>
      {item.options.map((option, index) =>
        <label key={index} className={answers[item.id] === index ? 'selected-option' : ''}>
          <input type="radio" required name={item.id} checked={answers[item.id] === index} onChange={() => onChange(item.id, index)} />
          <span dir="auto">{option}</span>
        </label>,
      )}
    </fieldset>,
  )}</div>;
}

export type Navigate = (path: string) => void;
export function navClick(event: MouseEvent<HTMLAnchorElement>, navigate: Navigate) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(event.currentTarget.getAttribute('href') ?? '/');
}

export const idFor = (value: string) => value.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');

export function inviteFromLocation() {
  return new URLSearchParams(location.hash.slice(1)).get('invite') ?? new URLSearchParams(location.search).get('invite') ?? '';
}
