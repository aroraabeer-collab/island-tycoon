// Full-screen loading transition used when stepping through a building's door (instanced interiors).
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class TransitionUi {
  private el: HTMLElement;
  private title: HTMLElement;
  private sub: HTMLElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'portal-fade';
    this.el.innerHTML = '<div class="pf-card"><div class="pf-spin"></div><h2></h2><p></p></div>';
    this.title = this.el.querySelector('h2')!;
    this.sub = this.el.querySelector('p')!;
    root.appendChild(this.el);
  }

  /** Fade to the card, run `swap` (teleport + wait for the room to load), then fade back in. */
  async run(title: string, sub: string, swap: () => Promise<unknown> | void) {
    this.title.textContent = title;
    this.sub.textContent = sub;
    this.el.classList.add('on');
    await sleep(300);
    const t0 = performance.now();
    await Promise.race([Promise.resolve(swap()), sleep(3000)]);
    await sleep(Math.max(0, 450 - (performance.now() - t0)));
    this.el.classList.remove('on');
    await sleep(300);
  }
}
