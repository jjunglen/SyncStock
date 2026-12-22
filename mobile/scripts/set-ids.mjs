// Fills in what only exists once the Apple and Google accounts do:
//   node scripts/set-ids.mjs --team ABCDE12345
//   node scripts/set-ids.mjs --google-ios 123-abc.apps.googleusercontent.com --google-web 123-xyz.apps.googleusercontent.com
// --team lets links to a store open the app (Apple reads the file from
// every store's address). The Google ones show "Continue with Google".
import fs from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { team: { type: "string" }, "google-ios": { type: "string" }, "google-web": { type: "string" } } });
const at = (p) => new URL(`../${p}`, import.meta.url);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

if (values.team) {
  if (!/^[A-Z0-9]{10}$/.test(values.team)) stop("A Team ID is 10 capital letters and numbers.");
  fs.mkdirSync(at("../client/public/.well-known/"), { recursive: true });
  const pages = ["/", "/browse", "/browse/*", "/p/*", "/store/dashboard", "/store/profile"].map((p) => ({ "/": p }));
  fs.writeFileSync(at("../client/public/.well-known/apple-app-site-association"), `${JSON.stringify({ applinks: { details: [{ appIDs: [`${values.team}.io.syncstock.app`], components: pages }] } }, null, 2)}\n`);
  console.log("Wrote client/public/.well-known/apple-app-site-association");
}

if (values["google-ios"] || values["google-web"]) {
  const ios = values["google-ios"] || "";
  const web = values["google-web"] || "";
  const id = /^([\w-]+)\.apps\.googleusercontent\.com$/;
  if (!id.test(ios) || !id.test(web)) stop("Give both --google-ios and --google-web, each ending in .apps.googleusercontent.com.");
  const settings = at("src/settings.js");
  fs.writeFileSync(settings, fs.readFileSync(settings, "utf8").replace(/(GOOGLE_IOS_CLIENT_ID = )".*"/, `$1"${ios}"`).replace(/(GOOGLE_WEB_CLIENT_ID = )".*"/, `$1"${web}"`));
  // Google hands back to the app through this address
  const plist = at("ios/App/App/Info.plist");
  const back = `com.googleusercontent.apps.${id.exec(ios)[1]}`;
  const block = `\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${back}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n`;
  const text = fs.readFileSync(plist, "utf8").replace(/\t<key>CFBundleURLTypes<\/key>\n\t<array>[\s\S]*?\n\t<\/array>\n/, "");
  fs.writeFileSync(plist, text.replace("\t<key>FirebaseMessagingAutoInitEnabled</key>", () => `${block}\t<key>FirebaseMessagingAutoInitEnabled</key>`));
  console.log("Continue with Google is on");
}
if (!Object.keys(values).length) stop("Nothing to set. See the top of this file.");
