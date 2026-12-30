import { useEffect, useState } from "react";
import { LuCircleCheck } from "react-icons/lu";
import Button from "../ui/Button.jsx";
import Spinner from "../ui/Spinner.jsx";
import Switch from "../ui/Switch.jsx";
import api from "../../lib/api.js";

// Saving one of these changes how stories look
const LOOK = ["story-layout", "story-colors", "story-font", "story-name"];

// Stories page → Settings: the new-arrivals email and how stories look.
// Switches save straight away. onLook: called after the look changes, so
// the page can draw its pictures again.
export default function StorySettings({ onLook }) {
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  // Instagram stories: the newest in-stock product in each layout
  // (layout key → picture)
  const [storyPreviews, setStoryPreviews] = useState({});
  const [storyNote, setStoryNote] = useState("");
  // Story colors being edited (saved with "Save story colors")
  const [storyColors, setStoryColors] = useState(null);

  // Re-made after the colors are saved, so it always shows the real look
  const loadStoryPreviews = (layouts = settings?.story_layouts) =>
    (layouts || []).forEach(({ key }) =>
      api
        .get("/store/stories/preview", { params: { layout: key }, responseType: "blob" })
        .then((res) =>
          setStoryPreviews((old) => {
            if (old[key]) URL.revokeObjectURL(old[key]);
            return { ...old, [key]: URL.createObjectURL(res.data) };
          }),
        )
        .catch(() => {}),
    );

  // The story fonts, so each option in the Font picker shows itself
  useEffect(() => {
    if (document.getElementById("story-fonts")) return;
    const link = document.createElement("link");
    link.id = "story-fonts";
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Oswald:wght@500&family=Bebas+Neue&family=Anton&family=Fredoka:wght@600&family=Poiret+One&family=Playfair+Display:wght@700&family=Courier+Prime:wght@700&family=Montserrat:wght@700&family=Inter:wght@700&display=swap";
    document.head.appendChild(link);
  }, []);

  const saveStoryFont = async (font) => {
    await run("story-font", () => api.put("/store/settings", { story_font: font }), "Font saved");
    loadStoryPreviews();
  };

  const saveStoryColors = async () => {
    await run(
      "story-colors",
      () =>
        api.put("/store/settings", {
          story_background: storyColors.background,
          story_box_color: storyColors.box,
          story_text_color: storyColors.text,
        }),
      "Story colors saved",
    );
    loadStoryPreviews();
  };

  const sendTestStories = async () => {
    setBusy("stories-test");
    setStoryNote("");
    try {
      const res = await api.post("/store/stories/test");
      setStoryNote(res.data.message);
    } catch (err) {
      setStoryNote(err.response?.data?.message || "Couldn't send the test email.");
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    api
      .get("/store/settings")
      .then((res) => {
        const data = res.data.data;
        setSettings(data);
        loadStoryPreviews(data.story_layouts);
        setStoryColors({ background: data.story_background, box: data.story_box_color, text: data.story_text_color });
      })
      .catch(() => setError("Couldn't load your story settings. Try again."));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const run = async (key, request, message) => {
    setBusy(key);
    setError("");
    try {
      const res = await request();
      setSettings(res.data.data);
      setSaved(message);
      setTimeout(() => setSaved(""), 2000);
      if (LOOK.includes(key)) onLook?.();
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't save. Try again.");
    } finally {
      setBusy("");
    }
  };

  if (!settings) return error ? <p role="alert" className="text-sm text-danger">{error}</p> : <Spinner size={20} />;
  const magazine = settings.story_layout === "magazine";

  return (
    <div>
      <h2 className="font-semibold">Settings</h2>
      <p role="status" className="mb-2 flex min-h-5 items-center gap-1 text-xs text-live">
        {saved && <><LuCircleCheck size={13} aria-hidden="true" /> {saved}</>}
      </p>
      {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">Email me new-arrival stories</span>
        <Switch
          label="Email me new-arrival stories"
          checked={settings.instagram_stories}
          disabled={busy === "stories"}
          onChange={(value) =>
            run("stories", () => api.put("/store/settings", { instagram_stories: value }), value ? "Stories email on" : "Stories email off")
          }
        />
      </div>

      <p className="text-xs text-text-muted mt-5 mb-2">When to send</p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="When to send stories">
        {[
          { value: "daily", title: "Every morning", detail: "9 AM Central, with everything new since the last email" },
          { value: "batch", title: "After each batch", detail: "15 minutes after new items stop coming in, once there are 2 or more" },
        ].map((option) => {
          const selected = settings.story_frequency === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy === "story-frequency"}
              onClick={() =>
                !selected &&
                run("story-frequency", () => api.put("/store/settings", { story_frequency: option.value }), "Saved")
              }
              className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${selected ? "border-text bg-text/5" : "border-border hover:border-text/20"}`}
            >
              <span className="block text-sm font-medium">{option.title}</span>
              <span className="block text-xs text-text-muted">{option.detail}</span>
            </button>
          );
        })}
      </div>

      {settings.story_layouts && (
        <>
          <p className="text-xs text-text-muted mt-5 mb-2">Layout, shown with your newest item</p>
          <div className="grid grid-cols-2 gap-3 max-w-sm" role="radiogroup" aria-label="Story layout">
            {settings.story_layouts.map((layout) => {
              const selected = settings.story_layout === layout.key;
              return (
                <button
                  key={layout.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={busy === "story-layout"}
                  onClick={() =>
                    !selected &&
                    run("story-layout", () => api.put("/store/settings", { story_layout: layout.key }), `${layout.label} layout saved`)
                  }
                  className={`rounded-lg border p-2 text-left transition-colors ${selected ? "border-text bg-text/5" : "border-border hover:border-text/20"}`}
                >
                  <span className="block aspect-[9/16] overflow-hidden rounded-md border border-border bg-surface">
                    {storyPreviews[layout.key] && (
                      <img src={storyPreviews[layout.key]} alt="" className="h-full w-full object-cover" />
                    )}
                  </span>
                  <span className="mt-2 flex items-center justify-between gap-2 px-1 text-sm font-medium">
                    {layout.label}
                    {selected && <span className="text-xs font-normal text-text-muted">In use</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {storyColors && (
        <>
          <p className="text-xs text-text-muted mt-5 mb-2">Colors</p>
          <div className="flex flex-wrap gap-2 mb-3">
            {[
              { label: "Classic white", background: "#ffffff", box: "#0b0b0b", text: "#ffffff" },
              { label: "Black", background: "#0b0b0b", box: "#ffffff", text: "#0b0b0b" },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setStoryColors({ background: preset.background, box: preset.box, text: preset.text })}
                className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:border-text/20"
              >
                <span
                  className="inline-flex h-4 w-4 items-center justify-center rounded border border-border"
                  style={{ background: preset.background }}
                  aria-hidden="true"
                >
                  <span className="h-1.5 w-2.5" style={{ background: preset.box }} />
                </span>
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            {[
              { key: "background", label: "Background" },
              { key: "box", label: "Label boxes" },
              { key: "text", label: "Label text" },
            ].filter(({ key }) => key === "background" || !magazine).map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="color"
                  value={storyColors[key]}
                  onChange={(e) => setStoryColors((c) => ({ ...c, [key]: e.target.value }))}
                  aria-label={`Story ${label.toLowerCase()} color`}
                  className="h-9 w-10 cursor-pointer rounded-lg border border-border bg-surface p-1"
                />
                {label}
              </label>
            ))}
          </div>
          <div className="mt-3">
            <Button
              variant="primary"
              size="sm"
              disabled={
                busy === "story-colors" ||
                (storyColors.background === settings.story_background &&
                  storyColors.box === settings.story_box_color &&
                  storyColors.text === settings.story_text_color)
              }
              onClick={saveStoryColors}
            >
              Save story colors
            </Button>
          </div>
        </>
      )}

      {/* Magazine always shows the name, in its own fonts */}
      {!magazine && <div className="mt-5 flex items-center justify-between gap-4">
        <span className="text-sm">
          Show item name
          <span className="block text-xs text-text-muted">Above the size and price</span>
        </span>
        <Switch
          label="Show item name"
          checked={!!settings.story_show_name}
          disabled={busy === "story-name"}
          onChange={async (value) => {
            await run(
              "story-name",
              () => api.put("/store/settings", { story_show_name: value }),
              value ? "Item name on" : "Item name off",
            );
            loadStoryPreviews();
          }}
        />
      </div>}

      {!magazine && settings.story_fonts && (
        <>
          <p className="text-xs text-text-muted mt-5 mb-2">Font</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Story font">
            {settings.story_fonts.map((font) => {
              const selected = settings.story_font === font.key;
              return (
                <button
                  key={font.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={busy === "story-font"}
                  onClick={() => !selected && saveStoryFont(font.key)}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${selected ? "border-text bg-text/5" : "border-border hover:border-text/20"}`}
                >
                  <span
                    className="block text-lg leading-tight truncate"
                    style={{
                      fontFamily: `"${font.family}", sans-serif`,
                      fontWeight: font.weight,
                      textTransform: font.upper ? "uppercase" : "none",
                    }}
                  >
                    Size 10 - $165
                  </span>
                  <span className="block text-xs text-text-muted">{font.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-5 flex flex-col gap-2 items-start">
        <Button variant="secondary" size="sm" disabled={busy === "stories-test"} onClick={sendTestStories}>
          {busy === "stories-test" ? "Sending..." : "Send me a test email"}
        </Button>
        <p className="text-xs text-text-muted">
          {storyNote || "Uses the last 24 hours of new arrivals (up to 10)."}
        </p>
      </div>
    </div>
  );
}
