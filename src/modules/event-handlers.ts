// Registers every cross-module event handler exactly once, the first time an event is emitted.
// Imported (lightweight, no module code) by the action runner, the page ctx builder and the cron routes.
// The module event files are loaded with dynamic import() inside the loader, so a render that emits nothing
// never loads them. core/events must NOT import this file (import cycle).
import { setHandlerLoader } from '@/core/events';

setHandlerLoader(async () => {
  const [{ EVENT_NAMES }, { on }, { runAutomations }] = await Promise.all([
    import('@/core/events/catalog'),
    import('@/core/events'),
    import('@/modules/automation/engine'),
  ]);
  await import('@/modules/accounting/events');
  await import('@/modules/credit_sales/events');
  await import('@/modules/inventory/events');

  // Automation rules listen to every catalog event. Runs in the emitter's transaction, after the module handlers.
  for (const name of EVENT_NAMES) {
    on(name, async (ctx, event) => {
      await runAutomations(ctx, event);
    });
  }
});
