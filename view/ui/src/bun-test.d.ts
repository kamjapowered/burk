// bun-test.d.ts: the part of bun:test the tests use, typed by hand so tsc
// checks them without a package (no bun-types, no node_modules).
declare module "bun:test" {
  interface Matchers {
    readonly not: Matchers;
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeNull(): void;
    toHaveLength(length: number): void;
    toBeInstanceOf(cls: abstract new (...args: never[]) => unknown): void;
    toThrow(message?: string): void;
  }
  export function describe(name: string, fn: () => void): void;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function expect(actual: unknown): Matchers;
  export function beforeEach(fn: () => void | Promise<void>): void;
  export function afterEach(fn: () => void | Promise<void>): void;
}
