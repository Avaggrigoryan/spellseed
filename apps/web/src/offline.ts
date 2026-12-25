import { t } from './i18n/index.ts';
import { toast } from './ui/index.ts';

/** Keeps the app on the device, and offers a newer version when one has arrived. */
export async function startOffline(): Promise<void> {
  // The development server changes its files all the time, and opened as a plain file there is no worker.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  const offer = (waiting: ServiceWorker) => {
    toast(t('common.newVersion'), { label: t('common.newVersionReload'), run: () => waiting.postMessage('use-new-version') });
  };

  // Also when another tab said yes: this page would otherwise ask the new version for files of the old one.
  // On the very first visit there was no old one.
  let hadOne = serviceWorker.controller !== null;
  serviceWorker.addEventListener('controllerchange', () => {
    if (hadOne) location.reload();
    hadOne = true;
  });

  try {
    const registration = await serviceWorker.register(new URL('sw.js', document.baseURI), { scope: './' });
    if (registration.waiting && hadOne) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const incoming = registration.installing!;
      incoming.addEventListener('statechange', () => {
        // On the first visit no earlier version is active. Safari may name the new one as the controller already here.
        if (incoming.state === 'installed' && registration.active && serviceWorker.controller) offer(incoming);
      });
    });
  } catch (error) {
    // Private windows and some school networks forbid it. Everything but opening without a connection still works.
    console.info('Not available offline:', error);
  }
}
