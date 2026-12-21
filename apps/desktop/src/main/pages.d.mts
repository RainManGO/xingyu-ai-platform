export const LOCAL_SCHEME: string
export const LOCAL_ORIGIN: string
export const DEFAULT_URL: string
export function escapeAttr(value: string): string
export function addressPage(current?: string, failed?: boolean): string
export function errorPage(): string
export function certificateErrorPage(): string
export function localPageUrl(pathname: string, prefill?: string, failed?: boolean): string
export function localPageHtml(pathname: string, value?: string, failed?: boolean): string
