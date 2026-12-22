// THE IPHONE'S PERMISSION. An iPhone gives a page its motion sensor only after the player allows it, in a
// system window that a tap has to open. The game never opens that window by itself: there is one switch in
// Settings, on iPhones only, off until it is chosen. A phone that needs no permission has no switch.
import { SETTINGS } from '../../../src/strings.js';
import { browserStorage } from '../../../server/src/client.js';
import { isIOS } from '../logic/install.js';

type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };
export const TILT_KEY = 'severgrow.card-tilt.v1';
const asks = (): Asks | null => {
  const e = (globalThis as { DeviceOrientationEvent?: Asks }).DeviceOrientationEvent;
  // Newer desktop browsers carry the same call and have nothing to tilt: the phone decides, not the call.
  return typeof e?.requestPermission === 'function' && isIOS() ? e : null;
};

/** Builds the switch after `after`, where one is needed. A yes from an earlier visit is asked for again
 *  on the first tap of this one (the phone remembers it for the visit and says nothing). */
export const mountTiltSwitch = (after: HTMLElement | null): HTMLInputElement | null => {
  const sensor = asks();
  if (!sensor || !after) return null;
  const store = browserStorage();
  const row = document.createElement('label');
  row.className = 'row switch-row';
  row.id = 'card-tilt-row';
  const word = document.createElement('span'), box = document.createElement('input');
  word.textContent = SETTINGS.tilt;
  box.type = 'checkbox';
  box.id = 'card-tilt';
  row.append(word, box);
  after.after(row);
  const set = (on: boolean): void => { box.checked = on; store?.set(TILT_KEY, on ? '1' : '0'); };
  const ask = (): void => { void sensor.requestPermission!().then((said) => { if (said !== 'granted') set(false); }, () => set(false)); };
  box.checked = store?.get(TILT_KEY) === '1';
  box.addEventListener('change', () => { set(box.checked); if (box.checked) ask(); });
  if (box.checked) window.addEventListener('click', ask, { once: true });
  return box;
};
