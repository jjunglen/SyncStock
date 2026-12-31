import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/wdth.css";
import "../../client/src/look/look.css";
import "./shell.css";
import { installTapPulse } from "../../client/src/lib/tapPulse.js";
import { Keyboard } from "@capacitor/keyboard";
import { installEasyKeyboard } from "../../client/src/lib/easyKeyboard.js";
import App from "./App.jsx";

installTapPulse();
installEasyKeyboard(Keyboard);

createRoot(document.getElementById("root")).render(<App />);
