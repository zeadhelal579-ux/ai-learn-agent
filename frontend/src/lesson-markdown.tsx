import { useEffect, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import type { Lesson } from './api';
import { idFor } from './common';

function nodeText(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(nodeText).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    return nodeText((children.props as { children?: ReactNode }).children);
  }
  return '';
}

function linkFor(value: string | undefined, source: string | null) {
  if (!value) return undefined;
  if (value.startsWith('#')) return value;
  try {
    const url = new URL(value, source ?? location.origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch { return undefined; }
}

export default function LessonMarkdown({ lesson }: { lesson: Lesson }) {
  useEffect(() => {
    const hash = location.hash.slice(1);
    if (!hash) return;
    try { document.getElementById(decodeURIComponent(hash))?.scrollIntoView(); }
    catch { /* Ignore a malformed URL fragment. */ }
  }, [lesson.id]);

  const heading = (Tag: 'h1' | 'h2' | 'h3' | 'h4') => ({ children }: { children?: ReactNode }) => <Tag id={idFor(nodeText(children))}>{children}</Tag>;
  return <article id="overview" className="prose" dir={lesson.source ? 'ltr' : 'rtl'}>
    <Markdown skipHtml remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{
      h1: heading('h1'), h2: heading('h2'), h3: heading('h3'), h4: heading('h4'),
      a: ({ href, children }) => <a href={linkFor(href, lesson.source)} target={href?.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{children}</a>,
      img: ({ src, alt }) => {
        const resolved = linkFor(src, lesson.source);
        if (!resolved || !resolved.startsWith('https://')) return null;
        const safe = resolved.startsWith('https://github.com/') ? resolved.replace('/blob/', '/raw/') : resolved;
        return <img src={safe} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" />;
      },
    }}>{lesson.markdown}</Markdown>
    {lesson.source && <p className="attribution"><a href={lesson.source} target="_blank" rel="noreferrer">المصدر الأصلي على GitHub</a> <span>·</span> <a href="/curriculum-license.txt" target="_blank" rel="noreferrer">ترخيص المحتوى</a></p>}
  </article>;
}

