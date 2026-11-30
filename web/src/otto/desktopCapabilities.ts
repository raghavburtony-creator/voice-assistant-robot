import type { DesktopStatus } from './desktop'

/** Plain local status lines for the desktop panel. This is diagnostic information,
 *  not a grant of permission and not proof that the window-management tools shipped. */
export function describeDesktopCapabilities(status: DesktopStatus): string[] {
  const session = status.sessionType?.trim() || 'unknown'
  const desktop = status.desktop?.trim() || 'unknown'
  const lines = [`Session: ${session}; desktop: ${desktop}.`]

  if (status.platform !== 'linux') {
    lines.push('Window control: unavailable; the current E7 window integration targets GNOME on Linux.')
    lines.push('Roaming: unavailable; the current E7 window-edge integration targets GNOME on Linux.')
    return lines
  }

  if (!status.desktop?.trim()) {
    lines.push('Window control: unknown; the host did not report a desktop environment.')
    lines.push('Roaming: unavailable until the desktop environment and window-edge support are known.')
    return lines
  }

  const isGnome = status.desktop
    .split(/[:;+_-]/)
    .some(part => part.toLowerCase() === 'gnome')
  if (!isGnome) {
    lines.push('Window control: unavailable; install and use a GNOME session for Otto’s desktop window integration.')
    lines.push('Roaming: unavailable; window-edge support is planned for GNOME only.')
    return lines
  }

  if (status.gnomeExtensionAvailable === true) {
    lines.push('GNOME extension: connected on the session D-Bus.')
    lines.push('Window control: the extension prerequisite is present; the checked window tools are a separate rollout.')
  } else if (status.gnomeExtensionAvailable === false) {
    lines.push('GNOME extension: not detected on the session D-Bus.')
    lines.push(
      status.sessionType?.toLowerCase() === 'wayland'
        ? 'Window control: unavailable; install and enable the Otto GNOME Shell extension, then log out and back in.'
        : 'Window control: unavailable; install and enable the Otto GNOME Shell extension.',
    )
  } else {
    lines.push('GNOME extension: status could not be determined.')
    lines.push('Window control: unavailable until the Otto GNOME Shell extension responds on the session D-Bus.')
  }

  lines.push('Roaming: unavailable until opt-in window-edge support is implemented.')
  return lines
}
