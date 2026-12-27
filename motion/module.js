/* Shared lifecycle wrapper for motion modules.
 *
 * Every module file defines its effect in `start(ctx)` and ends with:
 *
 *   const mod = defineModule(start);
 *   export const init = mod.init;      // start the effect → { destroy } | null
 *   export const destroy = mod.destroy; // stop whatever init() started
 *
 * Keeping the contract here means the six modules carry no copy-pasted
 * lifecycle code, and calling the exported destroy() (or a returned handle's
 * destroy()) is always safe: it releases only this module's latest instance
 * and never touches another module.
 */

export function defineModule(start) {
  let current = null;

  /** Start the effect. Replaces any previous instance of this module. */
  async function init(ctx) {
    destroy();
    const instance = await start(ctx);
    if (!instance) return null;
    const handle = {
      destroy() {
        if (current === handle) current = null;
        instance.destroy?.();
      },
    };
    current = handle;
    return handle;
  }

  /** Stop the effect started by init(), if any. Safe to call at any time. */
  function destroy() {
    const instance = current;
    current = null;
    instance?.destroy?.();
  }

  return { init, destroy };
}
