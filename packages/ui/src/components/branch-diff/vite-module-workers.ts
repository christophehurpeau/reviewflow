/** The part of vite's `Plugin` used here: this package does not depend on vite. */
interface ModuleWorkersPlugin {
  name: string;
  enforce: "pre";
  config: {
    order: "post";
    handler: () => { define: Record<string, string> };
  };
  transform: (code: string, id: string) => { code: string; map: null } | null;
}

const workerCall = /new Worker\((new URL\("[^"]+", import\.meta\.url\))\)/g;

/**
 * Lets the workers of the sources start in the stories, where they failed and
 * left their work to the page:
 *
 * - vite's dev server serves a worker as a module, and a classic one fails on
 *   its first `import`. The sources keep the classic call: Metro starts a
 *   worker through a script using `importScripts`, which a module worker lacks.
 * - storybook's react-native-web framework defines `global` as `window`, which
 *   vite evaluates at the start of every worker, where there is none.
 */
export const moduleWorkersPlugin = (): ModuleWorkersPlugin => ({
  name: "reviewflow:module-workers",
  // before vite reads the type of the worker from the call
  enforce: "pre",
  config: {
    // after the framework's own define
    order: "post",
    handler: () => ({ define: { global: "globalThis" } }),
  },
  transform(code, id) {
    if (id.includes("/node_modules/")) return null;
    const moduleCode = code.replaceAll(
      workerCall,
      'new Worker($1, { type: "module" })',
    );
    return moduleCode === code ? null : { code: moduleCode, map: null };
  },
});
