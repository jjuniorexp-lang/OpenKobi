/** Notas, contatos, memórias e trechos (main.js:800-873). */
import type { Handler } from './types';
import { str } from './types';
import { addXp } from './xp';

export const noteAdd: Handler = (S, p, { uid, effects }) => {
  if (!str(p['text']).trim()) return false;
  (S.notes = S.notes || []).push({ id: uid(), text: String(p['text']).trim(), at: Date.now() });
  addXp(S, 2, undefined, effects);
};

export const noteRemove: Handler = (S, p) => {
  S.notes = (S.notes || []).filter((x) => x.id !== p['id']);
};

export const contactSet: Handler = (S, p, { uid }) => {
  const n = str(p['name']).trim().slice(0, 60);
  if (!n || !p['phone']) return false;
  S.contacts = (S.contacts || []).filter((c) => c.name.toLowerCase() !== n.toLowerCase());
  S.contacts.push({ id: uid(), name: n, phone: String(p['phone']).replace(/\D/g, '') });
  S.contacts = S.contacts.slice(-300);
};

export const contactRemove: Handler = (S, p) => {
  const n = str(p['name']).trim().toLowerCase();
  S.contacts = (S.contacts || []).filter((c) => c.name.toLowerCase() !== n);
};

export const memoryAdd: Handler = (S, p, { uid }) => {
  const t = str(p['text']).trim().replace(/\s+/g, ' ').slice(0, 300);
  if (!t) return false;
  S.memories = (S.memories || []).filter((x) => x.text.toLowerCase() !== t.toLowerCase());
  S.memories.push({ id: uid(), text: t, at: Date.now() });
  S.memories = S.memories.slice(-120);
};

export const memoryRemove: Handler = (S, p) => {
  S.memories = (S.memories || []).filter((x) => x.id !== p['id']);
};

export const memoryStar: Handler = (S, p) => {
  const m = (S.memories || []).find((x) => x.id === p['id']);
  if (m) m.star = !m.star;
};

export const memoryClear: Handler = (S) => {
  S.memories = [];
};

export const snippetSave: Handler = (S, p, { uid }) => {
  if (!p['name'] || !p['text']) return false;
  S.snippets = (S.snippets || []).filter(
    (x) => x.name.toLowerCase() !== String(p['name']).toLowerCase(),
  );
  S.snippets.push({ id: uid(), name: String(p['name']).trim(), text: String(p['text']) });
};

export const snippetRemove: Handler = (S, p) => {
  S.snippets = (S.snippets || []).filter((x) => x.id !== p['id']);
};
