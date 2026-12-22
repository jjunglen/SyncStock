import { useState } from "react";
import { LuTrash2 } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import Spinner from "../ui/Spinner.jsx";
import api from "../../lib/api.js";
import { getSubdomain } from "../../lib/getSubdomain.js";
import { native, toApp } from "../../lib/native.js";

// What this browser remembers about the shopper (email on the login form,
// cart, sizes, last page), gone with the account
const forgetThisBrowser = () => {
  for (const storage of ["localStorage", "sessionStorage"]) {
    try {
      const box = window[storage];
      Object.keys(box)
        .filter((k) => k.startsWith("syncstock") && k !== "syncstock_theme")
        .forEach((k) => box.removeItem(k));
    } catch {
      // Storage blocked: nothing was kept
    }
  }
};

// Leaving, on the profile page: just this store, or the whole account at
// every store. Each asks once more first, since neither can be undone.
const WAYS = {
  store: {
    path: "/users/profile",
    ask: (name) => `Leave ${name}?`,
    what: (name) => `Your alerts and notifications at ${name} are deleted. Your account and any other stores you've joined stay as they are.`,
    yes: (name) => `Yes, leave ${name}`,
  },
  account: {
    path: "/users/account",
    ask: () => "Delete your account?",
    what: () => "This deletes your account at every store on SyncStock: your name, email, sizes, alerts and notifications. You can't undo it. Stores keep a record of past sales, without your name or email.",
    yes: () => "Yes, delete my account",
  },
};

export default function DeleteAccount({ storeName }) {
  const name = storeName || "this store";
  const [way, setWay] = useState(null); // "store" | "account": being confirmed
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      await api.delete(WAYS[way].path, { data: { confirm: true } });
      forgetThisBrowser();
      setDone(way === "account" ? "Your account is deleted." : `You've left ${name}.`);
      // A full reload, so every part of the page forgets them
      setTimeout(() => (native() ? toApp(way === "account" ? { signedout: "deleted" } : { left: getSubdomain() || "" }) : window.location.assign("/")), 1800);
    } catch (err) {
      setError(err.response?.data?.message || "That didn't work. Try again, or email hello@syncstock.io and we'll do it for you.");
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-6 mt-6">
      <div className="flex items-center gap-2 mb-1">
        <LuTrash2 size={16} className="text-text-muted" aria-hidden="true" />
        <h3 className="font-semibold">{way && !done ? WAYS[way].ask(name) : "Delete account"}</h3>
      </div>
      {done ? (
        <p className="text-sm" role="status">{done}</p>
      ) : way ? (
        <>
          <p className="text-sm text-text-muted mb-4">{WAYS[way].what(name)}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => { setWay(null); setError(""); }}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" disabled={busy} onClick={run}>
              {busy ? <Spinner size={14} /> : WAYS[way].yes(name)}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-text-muted mb-4">Leave this store, or delete your whole account and everything in it.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" size="sm" onClick={() => setWay("account")}>Delete my account</Button>
            <Button variant="secondary" size="sm" onClick={() => setWay("store")}>Just leave {name}</Button>
          </div>
        </>
      )}
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
