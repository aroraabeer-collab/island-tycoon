// Global keyboard shortcuts (ignored while typing in a text field).
import { isTyping } from './Input';

export interface KeyHooks {
  playing(): boolean; paused(): boolean; inMiniGame(): boolean; menuOpen(): boolean;
  escape(): void; chat(): void; gifts(): void; mute(): void; cycleGraphics(): void; judge(): void; fps(): void;
}

export function bindKeys(h: KeyHooks) {
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    if (e.code === 'Escape' && h.playing()) return h.escape();
    if (e.code === 'Enter' && h.playing() && !h.paused()) return h.chat();
    if (e.code === 'KeyG' && h.playing() && !h.inMiniGame() && !h.menuOpen()) h.gifts();
    if (e.code === 'KeyM') h.mute();
    if (e.code === 'KeyQ') h.cycleGraphics();
    if (e.code === 'F9') { e.preventDefault(); h.judge(); }
    if (e.code === 'KeyP') h.fps();
  });
}
