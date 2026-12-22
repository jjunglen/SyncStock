// The channel page is built with Shopify's own parts (<s-button>…), which
// load from Shopify. These keep it working with no internet; inner.css
// draws them.
class Press extends HTMLElement {
  connectedCallback() {
    this.tabIndex = 0;
    this.setAttribute("role", this.hasAttribute("href") ? "link" : "button");
    this.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), this.click());
    this.addEventListener("click", () => this.getAttribute("href") && window.open(this.getAttribute("href")));
  }
}
customElements.define("s-button", Press);
customElements.define("s-link", class extends Press {});
for (const [name, level] of [["s-page", 1], ["s-section", 2], ["s-banner", 2]])
  customElements.define(name, class extends HTMLElement {
    static observedAttributes = ["heading"];
    attributeChangedCallback() { this.head(); }
    connectedCallback() { this.head(); }
    // Its heading as real text, in a shadow root so React's own children stay put
    head() {
      this.shadowRoot || this.attachShadow({ mode: "open" });
      const text = this.getAttribute("heading");
      const h = document.createElement(`h${level}`);
      h.part = "heading";
      h.textContent = text || "";
      h.style.cssText = "margin:0 0 12px;font:inherit;font-weight:650;" + (level === 1 ? "font-size:20px" : "font-size:14px");
      this.shadowRoot.replaceChildren(...(text ? [h] : []), document.createElement("slot"), Object.assign(document.createElement("slot"), { name: "secondary-actions", style: "display:block" }));
    }
  });
