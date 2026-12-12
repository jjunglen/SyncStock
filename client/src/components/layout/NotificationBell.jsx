import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuBell } from "react-icons/lu";
import api from "../../lib/api.js";
import Switch from "../ui/Switch.jsx";
import { getPushSubscriptionStatus, subscribeToPush, unsubscribeFromPush } from "../../lib/push.js";

// iPhones only allow web notifications once the site is on the Home Screen
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export default function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmingClear, setConfirmingClear] = useState(false);
  // Browser notifications on this device: loading | subscribed |
  // not-subscribed | denied | unsupported (lib/push.js)
  const [pushStatus, setPushStatus] = useState("loading");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const containerRef = useRef(null);
  const navigate = useNavigate();

  // Read fresh each time the menu opens — the shopper may have changed
  // the permission in their browser settings meanwhile
  useEffect(() => {
    if (!isOpen) return;
    setPushError("");
    // Some browsers can stall on the service-worker lookup — never leave
    // the switch stuck checking
    const timeout = new Promise((resolve) => setTimeout(() => resolve("not-subscribed"), 3000));
    Promise.race([getPushSubscriptionStatus(), timeout])
      .then(setPushStatus)
      .catch(() => setPushStatus("unsupported"));
  }, [isOpen]);

  const togglePush = async (on) => {
    setPushBusy(true);
    setPushError("");
    try {
      if (on) await subscribeToPush();
      else await unsubscribeFromPush();
    } catch (err) {
      setPushError(
        /permission/i.test(err.message)
          ? "Your browser didn't allow notifications."
          : err.message || "Couldn't change browser notifications.",
      );
    } finally {
      setPushStatus(await getPushSubscriptionStatus().catch(() => "unsupported"));
      setPushBusy(false);
    }
  };

  const fetchNotifications = () => {
    api
      .get("/notifications?limit=20")
      .then((res) => setNotifications(res.data.data || []))
      .catch((err) => console.error("Failed to load notifications:", err))
      .finally(() => setLoading(false));
  };

  // New alerts show up without reloading: every 30 seconds while the
  // page is on screen, and right away when the shopper comes back to it
  useEffect(() => {
    fetchNotifications();
    const refresh = () => {
      if (document.visibilityState === "visible") fetchNotifications();
    };
    const timer = setInterval(refresh, 30 * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleClick = async (notification) => {
    if (!notification.read) {
      api.put(`/notifications/${notification.id}/read`).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n)),
      );
    }
    setIsOpen(false);
    if (notification.inventory_id) {
      const params = new URLSearchParams({ item: notification.inventory_id });
      if (notification.alert_id) params.set("alert", notification.alert_id);
      navigate(`/store/dashboard?${params.toString()}`);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    }
  };

  // Deleting is permanent, so the first click only arms the button
  const handleClearAll = async () => {
    if (!confirmingClear) {
      setConfirmingClear(true);
      return;
    }
    try {
      await api.delete("/notifications");
      setNotifications([]);
    } catch (err) {
      console.error("Failed to clear notifications:", err);
    } finally {
      setConfirmingClear(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => {
          setConfirmingClear(false);
          setIsOpen((prev) => !prev);
        }}
        className="relative p-2 rounded-lg text-text-muted hover:text-text hover:bg-text/5 transition-colors"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={isOpen}
      >
        <LuBell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-danger" />
        )}
      </button>

      {isOpen && (
        // Phones: just under the header, nearly full width (anchored to
        // the bell it ran off the left edge). Wider screens: a dropdown.
        <div className="pop-menu origin-top sm:origin-top-right fixed inset-x-3 top-[4.5rem] max-h-[70vh] sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 sm:max-h-[28rem] overflow-y-auto overscroll-contain bg-surface border border-border rounded-xl shadow-xl z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <p className="text-sm font-medium">Notifications</p>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  className="text-xs text-text-muted hover:text-text"
                >
                  Mark all read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  onClick={handleClearAll}
                  className={`text-xs ${confirmingClear ? "text-danger font-medium" : "text-text-muted hover:text-text"}`}
                >
                  {confirmingClear ? "Click again to clear" : "Clear all"}
                </button>
              )}
            </div>
          </div>

          {/* Browser (push) notifications on/off for this device — always
              shown; the switch is greyed out while the status loads */}
          {(
            <div className="px-4 py-3 border-b border-border">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm">Browser notifications</p>
                  <p className="text-xs text-text-muted">
                    {pushStatus === "unsupported"
                      ? isIOS()
                        ? "On iPhone, add this site to your Home Screen first."
                        : "Not available in this browser."
                      : pushStatus === "denied"
                        ? "Blocked — allow notifications for this site in your browser settings."
                        : "A pop-up on this device when your size restocks."}
                  </p>
                </div>
                {pushStatus !== "unsupported" && (
                  <Switch
                    size="sm"
                    label="Browser notifications"
                    checked={pushStatus === "subscribed"}
                    disabled={pushBusy || pushStatus === "denied" || pushStatus === "loading"}
                    onChange={togglePush}
                  />
                )}
              </div>
              {pushError && <p className="mt-1.5 text-xs text-danger">{pushError}</p>}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-text-muted px-4 py-6 text-center">
              Loading...
            </p>
          ) : notifications.length === 0 ? (
            <p className="text-sm text-text-muted px-4 py-6 text-center">
              No notifications yet
            </p>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-text/5 transition-colors flex gap-3 ${!n.read ? "bg-text/[0.02]" : ""}`}
                >
                  {n.image_url && (
                    <img
                      src={n.image_url}
                      alt=""
                      className="w-10 h-10 rounded-lg object-contain bg-white shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm break-words ${!n.read ? "text-text font-medium" : "text-text-muted"}`}
                    >
                      {n.message}
                    </p>
                    <p className="text-xs text-text-muted mt-0.5">
                      {new Date(n.sent_at).toLocaleDateString()}
                    </p>
                  </div>
                  {!n.read && (
                    <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
