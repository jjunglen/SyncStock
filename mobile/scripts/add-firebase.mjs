// Adds GoogleService-Info.plist (Firebase, for notifications) to the Xcode
// project. The file itself is a GitHub secret, not in the repo. Without it
// the app still builds; notifications just can't be turned on.
import fs from "node:fs";

const file = new URL("../ios/App/App.xcodeproj/project.pbxproj", import.meta.url);
const ID = "F1B2C3D41FED79650016851F";
const REF = "F1B2C3D51FED79650016851F";
const NAME = "GoogleService-Info.plist";
let s = fs.readFileSync(file, "utf8");
const after = (mark, line) => {
  if (!s.includes(mark)) throw new Error(`add-firebase: the Xcode project changed, no "${mark}"`);
  s = s.replace(mark, () => `${mark}\n${line}`);
};
if (!s.includes(ID)) {
  after("/* Begin PBXBuildFile section */", `\t\t${ID} /* ${NAME} in Resources */ = {isa = PBXBuildFile; fileRef = ${REF} /* ${NAME} */; };`);
  after("/* Begin PBXFileReference section */", `\t\t${REF} /* ${NAME} */ = {isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = "${NAME}"; sourceTree = "<group>"; };`);
  after("\t\t\t\t504EC3131FED79650016851F /* Info.plist */,", `\t\t\t\t${REF} /* ${NAME} */,`);
  after("\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,", `\t\t\t\t${ID} /* ${NAME} in Resources */,`);
  fs.writeFileSync(file, s);
}
console.log("Firebase file added to the project");
