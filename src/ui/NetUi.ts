// Multiplayer UI: a "Friends" button (host / join panel with the room code and player list), the chat
// log + input (Enter), and the "Visiting …'s island" banner for guests.

export interface NetUiHooks {
  host(name: string): void;
  join(code: string, name: string): void;
  leave(): void;
  chat(text: string): void;
  modal(open: boolean): void;
  name(): string;
}

export interface NetView { role: 'none' | 'host' | 'guest'; code: string; hostName: string; players: string[]; visiting: boolean }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class NetUi {
  private btn: HTMLButtonElement;
  private panel: HTMLElement | null = null;
  private log: HTMLElement;
  private input: HTMLInputElement;
  private banner: HTMLElement;
  private view: NetView = { role: 'none', code: '', hostName: '', players: [], visiting: false };
  private msg = '';
  private msgErr = false;

  constructor(private root: HTMLElement, private hooks: NetUiHooks) {
    const bar = root.querySelector('.meta-bar') ?? root;
    this.btn = document.createElement('button');
    this.btn.className = 'meta-btn panel friends';
    this.btn.textContent = '🌐 Friends';
    this.btn.title = 'Host your island or visit a friend (multiplayer)';
    this.btn.addEventListener('click', () => this.toggle());
    bar.appendChild(this.btn);
    this.log = document.createElement('div');
    this.log.className = 'chat-log';
    root.appendChild(this.log);
    this.input = document.createElement('input');
    this.input.className = 'chat-input panel';
    this.input.maxLength = 140;
    this.input.placeholder = 'Say something… (Enter to send, Esc to cancel)';
    this.input.style.display = 'none';
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const t = this.input.value.trim(); if (t) this.hooks.chat(t); this.closeChat(); }
      if (e.key === 'Escape') this.closeChat();
    });
    root.appendChild(this.input);
    this.banner = document.createElement('div');
    this.banner.className = 'visit-banner panel';
    this.banner.style.display = 'none';
    root.appendChild(this.banner);
  }

  get connected() { return this.view.role !== 'none'; }
  get chatOpen() { return this.input.style.display !== 'none'; }

  openChat() {
    if (!this.connected) return;
    this.input.style.display = '';
    this.input.value = '';
    document.exitPointerLock?.();
    this.input.focus();
  }

  private closeChat() { this.input.blur(); this.input.style.display = 'none'; }

  chat(name: string, text: string, mine: boolean) {
    const line = document.createElement('div');
    line.className = `chat-line${mine ? ' mine' : ''}`;
    line.innerHTML = `<b>${esc(name)}</b> ${esc(text)}`;
    this.log.appendChild(line);
    while (this.log.childElementCount > 7) this.log.firstElementChild!.remove();
    setTimeout(() => line.classList.add('old'), 9000);
  }

  status(text: string, error = false) { this.msg = text; this.msgErr = error; if (this.panel) this.renderPanel(); }

  render(v: NetView) {
    this.view = v;
    this.btn.classList.toggle('live', v.role !== 'none');
    this.btn.textContent = v.role === 'host' ? `🌐 ${v.code} · ${v.players.length + 1}` : v.role === 'guest' ? `🌐 ${v.players.length + 1} here` : '🌐 Friends';
    this.banner.style.display = v.visiting ? '' : 'none';
    if (v.visiting) {
      this.banner.innerHTML = `Visiting <b>${esc(v.hostName || '…')}</b>'s island <button>Leave</button>`;
      this.banner.querySelector('button')!.addEventListener('click', () => this.hooks.leave());
    }
    if (this.panel) this.renderPanel();
  }

  toggle() {
    if (this.panel) return this.close();
    this.panel = document.createElement('div');
    this.panel.className = 'meta-modal';
    this.panel.addEventListener('click', (e) => { if (e.target === this.panel) this.close(); });
    this.root.appendChild(this.panel);
    this.hooks.modal(true);
    this.renderPanel();
  }

  close(): boolean {
    if (!this.panel) return false;
    this.panel.remove();
    this.panel = null;
    this.hooks.modal(false);
    return true;
  }

  private renderPanel() {
    const p = this.panel!;
    const v = this.view;
    const name = esc(this.hooks.name());
    const players = v.players.length ? `<ul class="mp-players">${v.players.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted">No one else here yet.</p>';
    const body = v.role === 'host'
      ? `<p>Your island is open. Friends click <b>Friends → Join</b> and type:</p><div class="mp-code">${esc(v.code)}</div>${players}<div class="menu-actions"><button data-leave>Close my island</button><button class="primary" data-close>Done</button></div>`
      : v.role === 'guest'
        ? `<p>You're visiting <b>${esc(v.hostName)}</b>'s island. Your own island and save are safe at home.</p>${players}<div class="menu-actions"><button data-leave>Go home</button><button class="primary" data-close>Done</button></div>`
        : `<label class="mp-row">Your name <input data-name maxlength="16" value="${name}" placeholder="Islander"></label>
           <div class="mp-split">
             <div><h3>Host</h3><p class="muted">Open your island and get a code to share.</p><button class="primary" data-host>Host my island</button></div>
             <div><h3>Visit</h3><p class="muted">Enter a friend's 4-letter code.</p><input data-code maxlength="4" placeholder="ABCD" class="mp-code-in"><button class="primary" data-join>Join</button></div>
           </div>
           <p class="muted">Everyone needs the multiplayer server running (<code>npm run server</code>) and the game open from the same address.</p>`;
    p.innerHTML = `<div class="meta-card panel mp-card"><h2>🌐 Island visits</h2>${body}${this.msg ? `<p class="mp-status ${this.msgErr ? 'err' : ''}">${esc(this.msg)}</p>` : ''}${v.role === 'none' ? '<div class="menu-actions"><button data-close>Close</button></div>' : ''}</div>`;
    const nameIn = p.querySelector<HTMLInputElement>('[data-name]');
    const getName = () => (nameIn?.value.trim() || 'Islander').slice(0, 16);
    p.querySelector('[data-host]')?.addEventListener('click', () => this.hooks.host(getName()));
    p.querySelector('[data-join]')?.addEventListener('click', () => {
      const code = (p.querySelector<HTMLInputElement>('[data-code]')!.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length === 4) this.hooks.join(code, getName()); else this.status('Codes are 4 letters/numbers.', true);
    });
    p.querySelector('[data-leave]')?.addEventListener('click', () => this.hooks.leave());
    p.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close()));
  }
}
