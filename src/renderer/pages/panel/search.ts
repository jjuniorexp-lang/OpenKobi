/** Busca rápida (Ctrl+K / ⌘K): indexa as telas de configuração e destaca o item encontrado. */
import { esc } from '../../shared/ui/esc';
import { $, OPEN, P, PARENT, SEARCH, TAB_COLOR, TAB_SUB, TABS, cl, go, ic, qs, tabName, view } from './ctx';
import type { Flash, IdxItem } from './types';

export const nrm = (s: string): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const IDX_SEL = 'h2, details.sec > summary, .row, .mcard, .hub, .kcard, .bmode, .qr';

function idxInfo(el: Element): { label: string; desc?: string } | null {
  const t = (x: ChildNode | null) =>
    x ? (x.textContent as string).replace(/\s+/g, ' ').trim() : '';
  if (el.tagName === 'H2') return { label: t(el) };
  if (el.tagName === 'SUMMARY')
    return {
      label: t(qs(el, '.st b')),
      desc: t(qs(el, '.st span')),
    };
  if (el.classList.contains('row')) {
    const b = qs(el, '.lbl > b');
    return b ? { label: t(b), desc: t(qs(el, '.lbl > span')) } : null;
  }
  if (el.classList.contains('bmode')) {
    const b = qs(el, 'b');
    return { label: t(b && b.firstChild), desc: t(el.lastElementChild) };
  }
  if (el.classList.contains('qr')) return { label: t(qs(el, 'b')), desc: t(qs(el, 'p')) };
  const b = qs(el, 'b');
  return b
    ? {
        label: t(b),
        desc: t(qs(el, ':scope > span, .ht > span, .kt > span, .kh > .muted')),
      }
    : null;
}

function idxGroup(el: HTMLInputElement): string {
  const d = el.closest<HTMLElement>('details.sec');
  if (d)
    return el.tagName === 'SUMMARY' ? '' : (idxInfo(qs(d, 'summary')) as { label: string }).label;
  if (el.tagName === 'H2') return '';
  for (
    let n: HTMLElement | null = el;
    n && n.id !== 'view' && n.id !== 'idxroot';
    n = n.parentElement
  )
    for (let p = n.previousElementSibling; p; p = p.previousElementSibling)
      if (p.tagName === 'H2') return (p.textContent as string).replace(/\s+/g, ' ').trim();
  return '';
}

let IDX: IdxItem[] | null = null;
let QHITS: IdxItem[] = [];
let QSEL = 0;
let FLASH: Flash | null = null;

function buildIndex(views: Record<string, () => string>): IdxItem[] {
  const out: IdxItem[] = [];
  const keepTab = P.tab;
  const keepRT = P.RT;
  P.IDXING = true;
  try {
    for (const t of Object.keys(views)) {
      const parent = PARENT[t];
      const where = (parent ? tabName(parent) + ' › ' : '') + tabName(t);
      const kwEntry = SEARCH.find(([k]) => k === t);
      out.push({
        tab: t,
        top: true,
        label: tabName(t),
        path: (parent ? 'Em ' + tabName(parent) + ' · ' : '') + (TAB_SUB[t] || ''),
        hay: nrm(tabName(t)),
        kw: nrm((kwEntry ? kwEntry[1] : '') + ' ' + (TAB_SUB[t] || '')),
      });
      if (['home', 'chat', 'avisos', 'suporte'].includes(t)) continue;
      let root: HTMLElement | null;
      P.tab = t;
      try {
        root = new DOMParser()
          .parseFromString(
            '<div id="idxroot">' + (views[t] as () => string)() + '</div>',
            'text/html',
          )
          .getElementById('idxroot');
      } catch {
        continue;
      }
      const seen = new Set<string>();
      (root as HTMLElement).querySelectorAll<HTMLInputElement>(IDX_SEL).forEach((el) => {
        if (el.matches('.hub[data-tab]')) return;
        const i = idxInfo(el);
        const key = i && nrm(i.label);
        if (!key || seen.has(key)) return;
        if (
          el.classList.contains('row') &&
          (qs(el, '[data-memdel], [data-snrm], [data-ntrm], [data-ldel], [data-cmddel]') ||
            !qs(el, '.sw, .seg, input, select, textarea, button, .tag, .connected'))
        )
          return;
        seen.add(key);
        const d = el.closest<HTMLElement>('details.sec');
        const g = idxGroup(el);
        out.push({
          tab: t,
          key,
          sec: d ? (d.dataset['sec'] as string) : '',
          label: (i as { label: string }).label,
          path: where + (g ? ' › ' + g : ''),
          hay: key,
          kw: nrm(((i as { desc?: string }).desc || '') + ' ' + g),
        });
      });
    }
  } finally {
    P.tab = keepTab;
    P.RT = keepRT;
    P.IDXING = false;
  }
  return out;
}

function searchHits(q: string, views: Record<string, () => string>): IdxItem[] {
  const ts = nrm(q).split(' ').filter(Boolean);
  if (!ts.length) return [];
  if (!IDX) IDX = buildIndex(views);
  const out: { e: IdxItem; score: number }[] = [];
  for (const e of IDX) {
    let score = 0;
    for (const w of ts) {
      const s = e.hay.startsWith(w)
        ? 12
        : e.hay.split(' ').some((x: string) => x.startsWith(w))
          ? 9
          : e.hay.includes(w)
            ? 6
            : e.kw.split(' ').some((x: string) => x.startsWith(w))
              ? 3
              : e.kw.includes(w)
                ? 1
                : 0;
      if (!s) {
        score = 0;
        break;
      }
      score += s;
    }
    if (!score) continue;
    if (e.hay === ts.join(' ')) score += 10;
    if (e.top) score += 4;
    out.push({ e, score });
  }
  return out
    .sort((a, b) => b.score - a.score || a.e.label.length - b.e.label.length)
    .slice(0, 8)
    .map((x) => x.e);
}

export function showFlash(scroll: boolean): void {
  if (!FLASH) return;
  const age = Date.now() - FLASH.at;
  if (FLASH.tab !== P.tab || age > 2000) {
    FLASH = null;
    return;
  }
  const el = [...view.querySelectorAll<HTMLInputElement>(IDX_SEL)].find((x) => {
    const i = idxInfo(x);
    return i && nrm(i.label) === (FLASH as Flash).key;
  });
  if (!el) return;
  for (
    let d = el.closest<HTMLElement>('details');
    d;
    d = d.parentElement && d.parentElement.closest<HTMLElement>('details')
  )
    (d as HTMLDetailsElement).open = true;
  const tgt = (el.tagName === 'SUMMARY' ? el.parentElement : el) as HTMLElement;
  tgt.classList.add('flash');
  tgt.style.animationDelay = -age + 'ms';
  if (scroll) tgt.scrollIntoView({ block: 'center' });
}

export function initSearch(views: Record<string, () => string>): void {
  const qEl = $('q');
  const qRes = $('qres');

  const renderSearch = () => {
    const v = qEl.value.trim();
    QHITS = v ? searchHits(v, views) : [];
    if (QSEL >= QHITS.length) QSEL = 0;
    qRes.hidden = !v;
    qRes.innerHTML = !v
      ? ''
      : QHITS.length
        ? QHITS.map(
            (h, i) =>
              `<button class="${i === QSEL ? 'sel' : ''}" data-hit="${i}"><span class="tic" style="--c:${TAB_COLOR[h.tab] || '#888'}">${ic((TABS[h.tab] as [string, string])[0])}</span><div class="qt"><b>${esc(h.label)}</b><span>${esc(h.path)}</span></div></button>`,
          ).join('')
        : '<div class="qnone">Nada encontrado. Tente outra palavra, como "microfone" ou "atalho".</div>';
  };

  const closeSearch = (clear: boolean) => {
    if (clear) qEl.value = '';
    QSEL = 0;
    QHITS = [];
    qRes.hidden = true;
    qRes.innerHTML = '';
  };

  const openHit = (h?: IdxItem) => {
    if (!h) return;
    closeSearch(true);
    qEl.blur();
    if (h.sec) OPEN.add(h.tab + ':' + h.sec);
    FLASH = h.top ? null : { tab: h.tab, key: h.key || '', at: Date.now() };
    go(h.tab);
    showFlash(true);
  };

  qEl.addEventListener('focus', () => {
    IDX = buildIndex(views);
    renderSearch();
  });
  qEl.addEventListener('input', () => {
    QSEL = 0;
    renderSearch();
  });
  qEl.addEventListener('blur', () =>
    setTimeout(() => {
      if (document.activeElement !== qEl) closeSearch(false);
    }, 150),
  );
  qEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!QHITS.length) return;
      QSEL = (QSEL + (e.key === 'ArrowDown' ? 1 : QHITS.length - 1)) % QHITS.length;
      renderSearch();
      const s = qs(qRes, '.sel');
      if (s) s.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      openHit(QHITS[QSEL]);
    } else if (e.key === 'Escape') {
      closeSearch(true);
      qEl.blur();
    }
  });
  qRes.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const b = cl(e.target, '[data-hit]');
    if (b) openHit(QHITS[Number(b.dataset['hit'])]);
  });
  qRes.addEventListener('mousemove', (e) => {
    const b = cl(e.target, '[data-hit]');
    if (b && Number(b.dataset['hit']) !== QSEL) {
      QSEL = Number(b.dataset['hit']);
      qRes
        .querySelectorAll<HTMLInputElement>('[data-hit]')
        .forEach((x, i) => x.classList.toggle('sel', i === QSEL));
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'k' &&
      !P.capturing
    ) {
      e.preventDefault();
      qEl.focus();
      qEl.select();
    }
  });
}
