export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith(".") && !/\.[a-z0-9]+(?:\?.*)?$/i.test(specifier)) {
    try { return await nextResolve(`${specifier}.ts`, context); } catch { /* try the standard resolver below */ }
  }
  return nextResolve(specifier, context);
}
