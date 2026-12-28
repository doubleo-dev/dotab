/** `?touch=same` has everything drawn and reached under a finger as with a mouse (`data-dotab-touch`). */
export function touchFromAddress(): void {
  if (new URLSearchParams(window.location.search).get('touch') === 'same') document.documentElement.dataset.dotabTouch = 'same';
}
