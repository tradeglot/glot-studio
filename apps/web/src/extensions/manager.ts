// Installed extensions: install after consent, enable, disable, update, uninstall, and start the
// enabled ones in the host at boot. Code and theme files always come from the registry index with
// their hashes checked; a revoked or no longer listed extension is not started.
import type { ExtensionHost } from "./host";
import { addedPermissions } from "./manifest";
import {
  loadActiveTheme,
  loadFile,
  loadInstalled,
  loadRegistry,
  saveActiveTheme,
  saveInstalled,
  type Installed,
  type RegistryEntry,
} from "./registry";

export class ExtensionManager {
  entries: RegistryEntry[] = [];
  installed: Installed[] = loadInstalled();
  /** Last start error per extension id. */
  readonly errors = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly host: ExtensionHost,
    private readonly registryUrl?: string,
  ) {
    host.onChange(() => this.changed());
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  entry(id: string): RegistryEntry | undefined {
    return this.entries.find((e) => e.manifest.extension.id === id);
  }

  mine(id: string): Installed | undefined {
    return this.installed.find((i) => i.id === id);
  }

  /** Loads the index and starts every enabled extension that is still listed and not revoked. */
  async boot(): Promise<void> {
    this.entries = await loadRegistry(this.registryUrl);
    const theme = loadActiveTheme();
    if (theme && !this.mine(theme.ext)?.enabled) saveActiveTheme(null);
    else if (theme) saveActiveTheme(theme);
    for (const i of this.installed) if (i.enabled) await this.run(i.id);
    this.changed();
  }

  /** Permissions an update would add (the UI asks again when this is not empty). */
  updateNeedsConsent(id: string): string[] {
    const e = this.entry(id);
    const i = this.mine(id);
    return e && i ? addedPermissions(i.manifest, e.manifest) : [];
  }

  async install(id: string): Promise<void> {
    const e = this.entry(id);
    if (!e || e.revoked) throw new Error(`${id} is not available`);
    const rest = this.installed.filter((i) => i.id !== id);
    this.installed = [
      ...rest,
      { id, version: e.manifest.extension.version, enabled: true, manifest: e.manifest },
    ];
    saveInstalled(this.installed);
    await this.run(id);
    this.changed();
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const i = this.mine(id);
    if (!i) return;
    i.enabled = enabled;
    saveInstalled(this.installed);
    if (enabled) await this.run(id);
    else {
      this.host.stop(id);
      if (loadActiveTheme()?.ext === id) saveActiveTheme(null);
    }
    this.changed();
  }

  uninstall(id: string): void {
    this.host.stop(id);
    if (loadActiveTheme()?.ext === id) saveActiveTheme(null);
    this.installed = this.installed.filter((i) => i.id !== id);
    saveInstalled(this.installed);
    this.errors.delete(id);
    this.changed();
  }

  async useTheme(ext: string, themeId: string | null): Promise<void> {
    if (!themeId) return saveActiveTheme(null);
    const e = this.entry(ext);
    const theme = e?.manifest.contributes.themes?.find((t) => t.id === themeId);
    if (!e || !theme) return;
    const colors = JSON.parse(await loadFile(e, theme.path)) as Record<string, string>;
    saveActiveTheme({ ext, id: themeId, kind: theme.kind, colors });
    this.changed();
  }

  private async run(id: string): Promise<void> {
    const e = this.entry(id);
    const i = this.mine(id);
    this.errors.delete(id);
    if (!e || !i) return;
    if (e.revoked) {
      this.errors.set(id, "revoked");
      i.enabled = false;
      saveInstalled(this.installed);
      return;
    }
    if (addedPermissions(i.manifest, e.manifest).length) {
      // A new version asks for more: it runs only after the user agrees again (install()).
      this.errors.set(id, "consent");
      return;
    }
    if (i.version !== e.manifest.extension.version) {
      i.version = e.manifest.extension.version;
      i.manifest = e.manifest;
      saveInstalled(this.installed);
    }
    const main = e.manifest.extension.main;
    if (!main) return;
    try {
      await this.host.start(e.manifest, await loadFile(e, main));
    } catch (err) {
      this.host.stop(id);
      this.errors.set(id, err instanceof Error ? err.message : String(err));
    }
  }
}
