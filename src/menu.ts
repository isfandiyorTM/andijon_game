import { $ } from './hud';

export interface Item { text: string; right?: string; note?: string; off?: boolean; icon?: string; color?: string; act?: () => void; /** menu stays open after a choice */ stay?: boolean; /** slider */ value?: number; set?: (v: number) => void; head?: boolean }
export interface Page { title: string; sub?: string; items: Item[] | (() => Item[]); back?: () => void; html?: string }
/** One list for everything: pause menu, shops, phone and garage. Works with mouse, touch, keys and gamepad. */
export class Menu {
  open = false; private page: Page | null = null; private at = 0; private el = $('menu'); private list = $('menuList'); private items: Item[] = [];
  constructor(private onToggle: (open: boolean) => void, private tick: () => void) { $('menuClose').addEventListener('click', () => this.key('close')); this.el.addEventListener('click', (e) => { if (e.target === this.el) this.key('close'); }); }
  show(p: Page) { this.page = p; this.at = 0; const was = this.open; this.open = true; this.el.hidden = false; this.draw(); this.at = Math.max(0, this.items.findIndex((i) => !i.off && !i.head)); this.mark(); if (!was) this.onToggle(true); }
  refresh() { if (this.open) { this.draw(); this.mark(); } }
  close() { if (!this.open) return; this.open = false; this.page = null; this.el.hidden = true; this.onToggle(false); }
  private draw() {
    const p = this.page!; $('menuTitle').textContent = p.title; $('menuSub').textContent = p.sub ?? ''; $('menuSub').hidden = !p.sub; const h = $('menuHtml'); h.innerHTML = p.html ?? ''; h.hidden = !p.html; this.items = typeof p.items === 'function' ? p.items() : p.items; this.list.innerHTML = '';
    let n = 0; this.items.forEach((it, i) => {
      if (it.head) { const d = document.createElement('div'); d.className = 'mhead'; d.textContent = it.text; this.list.append(d); return; } if (it.set) { const l = document.createElement('label'); l.className = 'mrow slide'; const s = document.createElement('span'), r = document.createElement('input'); s.textContent = it.text; r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(it.value ?? 0); r.addEventListener('input', () => it.set!(Number(r.value))); l.append(s, r); this.list.append(l); l.dataset.i = String(i); return; }
      const b = document.createElement('button'); b.className = 'mrow'; b.dataset.i = String(i); b.disabled = !!it.off; n++; const k = document.createElement('kbd'); k.textContent = n < 10 ? String(n) : ''; const t = document.createElement('span'); t.className = 'mtext'; t.textContent = it.text; if (it.note) { const s = document.createElement('small'); s.textContent = it.note; t.append(s); } const r = document.createElement('span'); r.className = 'mright'; r.textContent = it.right ?? ''; b.append(k); if (it.color) { const c = document.createElement('i'); c.className = 'dot'; c.style.background = it.color; b.append(c); } b.append(t, r); b.addEventListener('click', () => this.pick(i)); b.addEventListener('pointerenter', () => { this.at = i; this.mark(); }); this.list.append(b);
    });
  }
  private mark() { for (const c of this.list.children as unknown as HTMLElement[]) { const on = Number(c.dataset.i) === this.at; c.classList.toggle('at', on); if (on) c.scrollIntoView({ block: 'nearest' }); } }
  private pick(i: number) { const it = this.items[i]; if (!it || it.off || !it.act) return; this.tick(); const p = this.page; it.act(); if (it.stay && this.page === p) this.refresh(); else if (this.page === p) this.close(); }
  key(a: string) {
    if (a === 'close') { const p = this.page; if (p?.back) p.back(); else this.close(); return; } if (/^n\d$/.test(a)) { const n = Number(a[1]); let c = 0; const i = this.items.findIndex((it) => !it.head && !it.set && ++c === n); if (i >= 0) this.pick(i); return; }
    if (a === 'up' || a === 'down') { const d = a === 'up' ? -1 : 1; for (let k = 0; k < this.items.length; k++) { this.at = (this.at + d + this.items.length) % this.items.length; const it = this.items[this.at]; if (!it.off && !it.head) break; } this.mark(); return; } if (a === 'left' || a === 'right') { const it = this.items[this.at]; if (it?.set) { it.value = Math.max(0, Math.min(1, (it.value ?? 0) + (a === 'left' ? -0.1 : 0.1))); it.set(it.value); this.draw(); this.mark(); } return; } if (a === 'ok' || a === 'use') this.pick(this.at);
  }
}
