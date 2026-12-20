// ONE lobby action at a time, on screen: the key a find / create / join came from is locked with
// `aria-busy` (a pending face) while its request is out, and given back exactly as it was. A part of
// the online lobby (web/src/online/lobby-ui.ts), moved out unchanged; the guard that decides is
// online/lobby-action.ts, and this only paints the control.

/** The painter the lobby's action guard calls: the action that is pending, or null when none is. */
export const createPendingKey = () => {
  const pendingControlIds: Record<string, string> = { find: 'online-find', create: 'online-create', join: 'online-join-submit' };
  let pendingControl: HTMLButtonElement | null = null;
  return (action: string | null) => {
    if (pendingControl) {
      // Give the key back exactly as it was: a control disabled for its own reason stays disabled.
      pendingControl.disabled = pendingControl.dataset.pendingWasDisabled === '1';
      pendingControl.removeAttribute('aria-busy');
      pendingControl.classList.remove('is-pending');
      delete pendingControl.dataset.pendingWasDisabled;
      pendingControl = null;
    }
    if (!action) return;
    const el = document.getElementById(pendingControlIds[action] ?? '') as HTMLButtonElement | null;
    if (!el) return;
    pendingControl = el;
    el.dataset.pendingWasDisabled = el.disabled ? '1' : '0';
    el.disabled = true;
    el.setAttribute('aria-busy', 'true');
    el.classList.add('is-pending');
  };
};
