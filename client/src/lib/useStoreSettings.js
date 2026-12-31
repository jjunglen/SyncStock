import { useState } from "react";
import api from "./api.js";

// The merchant's store settings and saving them, for every page that has
// some (Store settings, Stories → Settings). Load them with setSettings.
//   save(key, changes, message) — saves these settings, then says message
//   run(key, request, message)  — the same for a request of its own (the logo)
//   busy  — the key being saved; saved — the message, for 2 seconds
//   error — what went wrong; onSaved(key): called after a save
export default function useStoreSettings({ onSaved } = {}) {
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const run = async (key, request, message) => {
    setBusy(key);
    setError("");
    try {
      const res = await request();
      setSettings(res.data.data);
      setSaved(message);
      setTimeout(() => setSaved(""), 2000);
      onSaved?.(key);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't save. Try again.");
    } finally {
      setBusy("");
    }
  };
  const save = (key, changes, message) => run(key, () => api.put("/store/settings", changes), message);

  return { settings, setSettings, busy, setBusy, error, setError, saved, run, save };
}
