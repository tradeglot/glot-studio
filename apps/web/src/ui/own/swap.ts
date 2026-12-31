// The own-account views take the place of the paper ones only while such an account is in use.
import type { ActiveAccount } from "../../trader/active-account";

/** Puts the own view in its paper host while an own account is in use, and takes it out after. */
export function swap(host: HTMLElement, view: HTMLElement, store: ActiveAccount): void {
  const a = store.current;
  if (!a) {
    delete host.dataset.own;
    view.remove();
    return;
  }
  host.dataset.own = a.money;
  if (view.parentElement !== host) host.append(view);
}
