import Switch from "../ui/Switch.jsx";

// One on/off store setting: its words, and a switch that saves right away.
//   store    — useStoreSettings()
//   field    — the setting's name on the server ("weekly_report")
//   text     — beside the switch; label: what screen readers call it
//   note     — a smaller line under the text
//   done     — [said once it's on, said once it's off]
//   checked / disabled — when it's not simply the saved value
//   onSaved  — after it saved
export default function SettingSwitch({ store, field, text, label = text, note, done, checked = !!store.settings[field], disabled = false, className = "", onSaved }) {
  return (
    <div className={`flex items-center justify-between gap-4 ${className}`}>
      <span className="text-sm">
        {text}
        {note && <span className="block text-xs text-text-muted">{note}</span>}
      </span>
      <Switch
        label={label}
        checked={checked}
        disabled={store.busy === field || disabled}
        onChange={async (value) => {
          await store.save(field, { [field]: value }, done[value ? 0 : 1]);
          onSaved?.();
        }}
      />
    </div>
  );
}
