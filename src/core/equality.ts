/**
 * Structural equality over plain data: what a tab's state and a link group's shared state are.
 * The session operations use it as their no-op guard, so a surface that writes the value it
 * already holds on every render never churns the session, nor the storage behind it.
 *
 * Plain objects and arrays are compared member by member, whatever the order of an object's
 * keys; everything else (primitives, functions, class instances, dates) by `Object.is`. A key
 * whose value is `undefined` counts as absent, as it is once the session has been through JSON.
 */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (!sameValue(a[index], b[index])) return false;
    }
    return true;
  }

  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keysOfA = definedKeys(a);
  const keysOfB = definedKeys(b);
  if (keysOfA.length !== keysOfB.length) return false;
  for (const key of keysOfA) {
    if (!Object.hasOwn(b, key) || !sameValue(a[key], b[key])) return false;
  }
  return true;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function definedKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => value[key] !== undefined);
}
