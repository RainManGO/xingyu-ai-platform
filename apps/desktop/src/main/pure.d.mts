export function normalizePlatformOrigin(value: unknown): string | null
export function isPlatformOrigin(url: string, platformOrigin: string): boolean
export function isAllowedNavigation(url: string, platformOrigin: string, localOrigin: string): boolean
export function isAllowedExternal(url: unknown): boolean
export function isPermissionAllowed(): boolean
export function shouldTakeSingleInstanceLock(lockAcquired: boolean): boolean
