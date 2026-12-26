export const PRODUCT_NAME: string
export const LEGACY_USERDATA_DIR: string
export function configureUserData(app: {
  getPath(name: string): string
  setPath(name: string, path: string): void
}): string
export function configureDevBranding(
  app: {
    isPackaged: boolean
    setAboutPanelOptions(options: { applicationName: string }): void
    dock: { setIcon(icon: string): void }
  },
  iconPath: string,
): void
