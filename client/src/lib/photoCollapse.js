// Closing a product page (the X on its photo, StoreProduct.jsx): the photo
// shrinks back into the card it came from, the opening's "expand the same
// element" played in reverse (view transitions; App.css product-photo).
// The product page names its photo "product-photo"; the card for the same
// product, once the list is back on screen, takes the name too
// (ProductTile.jsx), and the browser animates one into the other.

let target = null;

export const isCollapseTarget = (id) => target != null && String(target) === String(id);

// Waits (briefly) for the list page to show the card; if it never comes
// (the list is still loading, or the card isn't on it), the pages just
// cross-fade
const cardShown = (maxMs) =>
  new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      if (document.querySelector("[data-collapse-target]") || Date.now() - start > maxMs) resolve();
      else setTimeout(check, 16);
    };
    check();
  });

// productId: the Shopify product id (the /p/ address and the cards both
// use it). go: leaves the product page (navigate back, or to the store's home)
export function collapseToCard(productId, go) {
  if (!document.startViewTransition) {
    go();
    return;
  }
  target = productId;
  const transition = document.startViewTransition(async () => {
    go();
    await cardShown(600);
  });
  transition.finished.finally(() => {
    target = null;
    for (const el of document.querySelectorAll("[data-collapse-target]")) {
      el.style.viewTransitionName = "";
      delete el.dataset.collapseTarget;
    }
  });
}
