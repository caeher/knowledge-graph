import { getCurrentInstance, onMounted, onScopeDispose } from 'vue';

/**
 * Activa algo mientras viva el componente. En el servidor no hay montaje ni
 * desmontaje: empezar en `setup` dejaría la suscripción abierta para siempre.
 */
export function whileMounted(start: () => () => void): void {
  let stop: (() => void) | undefined;
  const run = (): void => {
    stop = start();
  };
  if (getCurrentInstance() === null) {
    run();
  } else {
    onMounted(run);
  }
  onScopeDispose(() => {
    stop?.();
  });
}
