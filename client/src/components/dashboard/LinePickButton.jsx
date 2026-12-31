import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuBell, LuCheck, LuChevronRight, LuPlus } from "react-icons/lu";
import api from "../../lib/api.js";

// Product pop-out: "Every Kobe in my size" for a shoe from a line we know
// (the server says which: /users/size-picks/line). One tap turns on New
// arrivals in my size with this line picked (added to their other picks),
// with Undo. Hidden when they already get every new pair in their sizes,
// since a pick would only narrow that.
// shared: { profile, saveProfile } where the page already keeps the
// shopper's settings, so its Notifications switches change with this one.
export default function LinePickButton({ item, shared }) {
  const sneaker = item.category === "sneakers";
  const [info, setInfo] = useState(null); // { line, covered, everything }
  const [ownProfile, setOwnProfile] = useState(null);
  const profile = shared ? shared.profile : ownProfile;
  const [before, setBefore] = useState(null); // settings to go back to (Undo)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Asked again when the shared settings change, so this follows a switch
  // turned off in Notifications too
  const sharedProfile = shared?.profile;
  const isShared = !!shared;
  useEffect(() => {
    if (!sneaker || (isShared && !sharedProfile)) return undefined;
    let active = true;
    Promise.all([
      api.get(`/users/size-picks/line?product=${encodeURIComponent(item.product_name || "")}`),
      isShared ? null : api.get("/users/profile"),
    ])
      .then(([line, me]) => {
        if (!active) return;
        setInfo(line.data.data);
        if (me) setOwnProfile(me.data.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sneaker, item.product_name, isShared, sharedProfile]);

  if (!info?.line || !profile) return null;
  if (info.everything && !before) return null;
  const { line } = info;

  const save = async (settings, undo, covered) => {
    setBusy(true);
    setError("");
    try {
      if (shared) {
        // It says so itself when it couldn't save
        if (!(await shared.saveProfile(settings))) return;
      } else {
        const res = await api.put("/users/profile", settings);
        setOwnProfile((p) => ({ ...p, ...res.data.data }));
      }
      setInfo((i) => ({ ...i, covered, everything: false }));
      setBefore(undo);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't change that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const on = !!profile.notify_size_alerts;
  const picks = Array.isArray(profile.size_alert_picks) ? profile.size_alert_picks : null;
  const turnOn = () =>
    save(
      { notify_size_alerts: true, size_alert_picks: on && picks ? [...picks, line] : [line] },
      { notify_size_alerts: on, size_alert_picks: picks },
      true,
    );

  // The new look: one filled row, the same on a shoe's page and in a search
  if (shared) {
    const sized = profile.sizes?.length > 0;
    const row = (Icon, title, say) => (
      <>
        <span className="k-linebell"><Icon aria-hidden="true" /></span>
        <span className="k-grow"><b>{title}</b><span className="k-mute">{say}</span></span>
      </>
    );
    if (!sized) {
      return <Link className="k-lineall" to="/store/profile">{row(LuBell, `Every ${line} in your size`, "Add your sizes first")}<LuChevronRight aria-hidden="true" /></Link>;
    }
    if (info.covered) {
      return (
        <div className="k-lineall k-line-on" role="status">
          {row(LuCheck, `Every ${line} in your size`, "Alert on for new pairs")}
          {before && <button type="button" className="k-link" disabled={busy} onClick={() => save(before, null, false)}>Undo</button>}
        </div>
      );
    }
    return (
      <button type="button" className="k-lineall" data-tap="bell" disabled={busy} onClick={turnOn}>
        {row(LuBell, `Every ${line} in my size`, "Get told when any new pair lands")}
        <LuPlus aria-hidden="true" />
      </button>
    );
  }

  if (!profile.sizes?.length) {
    return (
      <p className="mt-3 text-xs text-text-muted">
        Want every {line} in your size?{" "}
        <Link to="/store/profile" className="font-medium text-text underline underline-offset-2">
          Add your sizes
        </Link>{" "}
        first.
      </p>
    );
  }

  if (info.covered) {
    return (
      <div className="mt-3">
        <div className="flex items-center gap-2 rounded-xl border border-live/30 bg-live/10 px-3 py-2.5 text-sm text-live">
          <LuCheck size={16} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {before ? `You'll hear about new ${line} pairs in ${profile.sizes.join(", ")}` : `New ${line} pairs in your size: on`}
          </span>
          {before && (
            <button
              type="button"
              disabled={busy}
              onClick={() => save(before, null, false)}
              className="shrink-0 font-medium underline underline-offset-2"
            >
              Undo
            </button>
          )}
        </div>
        {!before && (
          <p className="mt-1.5 text-xs text-text-muted">
            Change it in{" "}
            <Link to="/store/profile" className="underline underline-offset-2">
              your profile
            </Link>
            .
          </p>
        )}
        {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={busy}
        onClick={turnOn}
        className="flex w-full items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-left text-sm hover:border-text-muted disabled:opacity-60"
      >
        <LuBell size={16} aria-hidden="true" />
        <span className="min-w-0 flex-1">Every {line} in my size</span>
        <LuPlus size={16} aria-hidden="true" className="text-text-muted" />
      </button>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
