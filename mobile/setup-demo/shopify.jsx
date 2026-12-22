// Plain examples of the pages Shopify itself shows during setup. They're not
// Shopify's design, and each one says so.
import { useEffect, useRef } from "react";
import { PLAN } from "../../client/src/lib/plan.js";
import { shop } from "./merchant.js";

function Page({ title, children, wide }) {
  const top = useRef(null);
  useEffect(() => top.current?.focus({ preventScroll: true }), [title]);
  return (
    <div className="x-page" role="dialog" aria-modal="true" aria-label={title}>
      <p className="x-note">Example of a Shopify page. The real one looks different.</p>
      <div className={wide ? "x-wide" : "x-card"}>
        <h1 ref={top} tabIndex={-1}>{title}</h1>
        {children}
      </div>
    </div>
  );
}

const Mark = () => <img className="x-mark" src="/brand/syncstock-mark-dark.png" alt="" />;

export function Listing({ go }) {
  return (
    <Page title="SyncStock: Restock Alerts">
      <Mark />
      <p>Restock alerts in your shoppers&apos; sizes, from your own site.</p>
      <p className="x-quiet">Free plan available. {PLAN.name} is ${PLAN.price} a month with a {PLAN.trialDays}-day free trial.</p>
      <button className="x-main" onClick={() => go("approve")}>Install</button>
    </Page>
  );
}

export function Approve({ go, done }) {
  return (
    <Page title="Install SyncStock?">
      <p>On <b>{shop.name}</b>, SyncStock will be able to:</p>
      <ul>
        <li>See your products and stock</li>
        <li>See your orders, to show which sales came from alerts</li>
        <li>See your theme, to check the alerts button is on</li>
        <li>Add a sales channel and sales tracking</li>
      </ul>
      <p className="x-quiet">It can&apos;t change your products, prices or theme.</p>
      <button className="x-main" onClick={done}>Install</button>
      <button className="x-plain" onClick={() => go("listing")}>Cancel</button>
    </Page>
  );
}

export function Charge({ approve, decline }) {
  return (
    <Page title={`Approve SyncStock ${PLAN.name}`}>
      <dl>
        <div><dt>Free trial</dt><dd>{PLAN.trialDays} days</dd></div>
        <div><dt>After the trial</dt><dd>${PLAN.price}.00 every 30 days</dd></div>
        <div><dt>Billed on</dt><dd>Your Shopify invoice</dd></div>
      </dl>
      <p className="x-quiet">This is a demo. No one is charged.</p>
      <button className="x-main" onClick={approve}>Approve</button>
      <button className="x-plain" onClick={decline}>Cancel</button>
    </Page>
  );
}

export function Publishing({ allow, cancel }) {
  return (
    <Page title="Let SyncStock publish products?">
      <p>SyncStock will add your products to its own sales channel, so new stock shows up by itself.</p>
      <p className="x-quiet">Your online store doesn&apos;t change.</p>
      <button className="x-main" onClick={allow}>Allow</button>
      <button className="x-plain" onClick={cancel}>Not now</button>
    </Page>
  );
}

export function Editor({ section, save, cancel }) {
  return (
    <Page title="Theme editor" wide>
      <div className="x-bar">
        <span>{section ? "Section added: Restock alerts" : "App embeds: Restock alerts button is on"}</span>
        <span className="x-acts">
          <button className="x-plain" onClick={cancel}>Close</button>
          <button className="x-main" onClick={save}>Save</button>
        </span>
      </div>
      <div className="x-store" aria-label="Your online store">
        <b>{shop.name}</b>
        {section && (
          <div className="x-banner">
            <strong>Never miss a restock</strong>
            <span>Save your size and get an alert when it&apos;s back.</span>
            <i>Get restock alerts</i>
          </div>
        )}
        <div className="x-tiles" aria-hidden="true"><i /><i /><i /><i /></div>
        {(!section || shop.button) && <span className="x-float">Restock alerts</span>}
      </div>
    </Page>
  );
}
