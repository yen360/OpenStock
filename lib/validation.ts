// Runtime checks for server-action arguments. Callers can send any serializable
// value, so TypeScript types guarantee nothing here: an object such as
// { $ne: null } must be rejected before it can reach a database query.

// Covers "AAPL", "BRK.B", "2330.TW", "^GSPC", "BINANCE:BTCUSDT" and "EURUSD=X".
// "%" is allowed because the stock page passes its URL-encoded route param, so
// stored symbols can look like "BINANCE%3ABTCUSDT" or "M%26M.NS".
const SYMBOL_PATTERN = /^[A-Z0-9^%][A-Z0-9.:^=&%_/-]{0,63}$/i;
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

export function isValidSymbol(value: unknown): value is string {
    return typeof value === 'string' && SYMBOL_PATTERN.test(value.trim());
}

/** Returns the symbol trimmed and upper-cased, or throws. */
export function requireSymbol(value: unknown): string {
    if (!isValidSymbol(value)) {
        throw new Error('Invalid symbol');
    }
    return value.trim().toUpperCase();
}

/** Returns the string unchanged, or throws if it is not a string, blank or too long. */
export function requireString(value: unknown, field: string, maxLength: number): string {
    if (typeof value !== 'string' || value.trim() === '' || value.length > maxLength) {
        throw new Error(`Invalid ${field}`);
    }
    return value;
}

export function requireObjectId(value: unknown, field: string): string {
    if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
        throw new Error(`Invalid ${field}`);
    }
    return value;
}

export function requirePositiveNumber(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new Error(`Invalid ${field}`);
    }
    return value;
}

export function optionalBoolean(value: unknown, field: string, fallback: boolean): boolean {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'boolean') {
        throw new Error(`Invalid ${field}`);
    }
    return value;
}

/** For actions that take a single params object. */
export function requireParams<T extends object>(value: T): T {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('Invalid request');
    }
    return value;
}
