import type Phaser from "phaser";

type TouchLike = Pick<Touch, "identifier" | "pageX" | "pageY"> & { target: EventTarget | null };

/** O que o Phaser usa de um TouchEvent ao cancelar um toque (`InputManager.onTouchCancel`). */
interface CancelEvent {
  changedTouches: TouchLike[];
  timeStamp: number;
}

/**
 * Solta os dedos que o Phaser deixou presos.
 *
 * O Phaser registra também os toques que começam no HTML por cima do canvas (loja, relato) e só
 * solta o ponteiro quando o fim do toque sobe até a janela. Se o elemento tocado sai da página no
 * meio do toque (a loja redesenhando), o `touchend` não sobe e o ponteiro fica ativo para sempre.
 * Com `activePointers: 3`, dois presos deixam um dedo só: andar e atacar juntos param de funcionar.
 *
 * Aqui, antes de o Phaser ver cada toque, todo ponteiro ativo cujo dedo não está mais na tela
 * (fora de `touches` e de `changedTouches`) é cancelado.
 */
export function releaseStuckTouches(game: Phaser.Game): void {
  const check = (event: TouchEvent): void => {
    const manager = game.input;
    if (!manager) return;
    const onScreen = new Set<number>();
    for (const t of Array.from(event.touches)) onScreen.add(t.identifier);
    for (const t of Array.from(event.changedTouches)) onScreen.add(t.identifier);
    // O 0 é o mouse; os toques vêm depois.
    const stuck = manager.pointers.slice(1).filter((p) => p.active && !onScreen.has(p.identifier));
    if (stuck.length === 0) return;
    const cancel: CancelEvent = { changedTouches: stuck.map(lastTouch), timeStamp: event.timeStamp };
    (manager as unknown as { onTouchCancel(e: CancelEvent): void }).onTouchCancel(cancel);
  };
  for (const type of ["touchstart", "touchend", "touchcancel"] as const) {
    window.addEventListener(type, check, { capture: true, passive: true });
  }
}

/** Último toque conhecido do ponteiro (para ele soltar onde estava, não no canto da tela). */
function lastTouch(p: Phaser.Input.Pointer): TouchLike {
  const event = p.event as TouchEvent | undefined;
  const lists = event && "changedTouches" in event ? [event.changedTouches, event.touches] : [];
  for (const list of lists) {
    const t = Array.from(list).find((touch) => touch.identifier === p.identifier);
    if (t) return t;
  }
  return { identifier: p.identifier, pageX: 0, pageY: 0, target: null };
}
