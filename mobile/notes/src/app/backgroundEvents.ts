/**
 * Notifee's headless events: nothing to answer in Carnet any more (its notifications are the cook
 * mode's timers, pressed to open the app; reminders are Tasks'). Registered still, as Notifee asks.
 */
export async function handleBackgroundEvent(): Promise<void> {
  // Nothing to do: see above.
}
